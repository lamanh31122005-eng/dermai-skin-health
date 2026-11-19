import type { Consultation } from "./account";

export interface ConditionStat {
  name: string;
  consultations: number;
  questions: number;
  lastAskedAt: string;
}

export interface DailyQuestionStat {
  date: string;
  questions: number;
}

export interface PopularQuestion {
  question: string;
  count: number;
}

export const QUESTION_TOPICS = [
  "Thời điểm đi khám",
  "Chăm sóc tại nhà",
  "Theo dõi triệu chứng",
  "Thuốc và điều trị",
  "Khả năng lây lan",
  "Câu hỏi khác",
] as const;

export type QuestionTopic = (typeof QUESTION_TOPICS)[number];

export function classifyQuestion(body: string): QuestionTopic {
  const question = body.toLocaleLowerCase("vi");
  if (/khám|bệnh viện|chuyên khoa|nguy hiểm|bao lâu.*đi/.test(question)) return "Thời điểm đi khám";
  if (/thuốc|kem bôi|uống|điều trị|kháng sinh/.test(question)) return "Thuốc và điều trị";
  if (/lây|lây nhiễm|lây lan/.test(question)) return "Khả năng lây lan";
  if (/chăm sóc|rửa|dưỡng|kiêng|tại nhà|làm gì/.test(question)) return "Chăm sóc tại nhà";
  if (/theo dõi|dấu hiệu|triệu chứng|nặng hơn|thuyên giảm/.test(question)) return "Theo dõi triệu chứng";
  return "Câu hỏi khác";
}

function dayKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

export function buildDoctorAnalytics(consultations: Consultation[], now = new Date()) {
  const conditions = new Map<string, ConditionStat>();
  const questionsByDay = new Map<string, number>();
  const popularQuestions = new Map<string, PopularQuestion>();
  const topicCounts = new Map<QuestionTopic, number>();
  const conditionPeriods = new Map<string, { name: string; current: number; previous: number }>();
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const currentStart = todayStart - 6 * 86400000;
  const previousStart = currentStart - 7 * 86400000;
  const end = todayStart + 86400000;

  for (const consultation of consultations) {
    const name = consultation.conditionName?.trim() || "Chưa xác định";
    const userQuestions = consultation.messages.filter((message) => message.kind === "user");
    const previous = conditions.get(name);
    const latestMessageAt = userQuestions.at(-1)?.createdAt ?? consultation.updatedAt;
    conditions.set(name, {
      name,
      consultations: (previous?.consultations ?? 0) + 1,
      questions: (previous?.questions ?? 0) + userQuestions.length,
      lastAskedAt: previous && previous.lastAskedAt > latestMessageAt ? previous.lastAskedAt : latestMessageAt,
    });

    for (const message of userQuestions) {
      const timestamp = Date.parse(message.createdAt);
      if (timestamp >= previousStart && timestamp < end) {
        const period = conditionPeriods.get(name) ?? { name, current: 0, previous: 0 };
        if (timestamp >= currentStart) period.current += 1;
        else period.previous += 1;
        conditionPeriods.set(name, period);
      }
      const day = dayKey(message.createdAt);
      questionsByDay.set(day, (questionsByDay.get(day) ?? 0) + 1);
      const normalized = message.body.trim().replace(/\s+/g, " ");
      const key = normalized.toLocaleLowerCase("vi");
      const existing = popularQuestions.get(key);
      popularQuestions.set(key, { question: existing?.question ?? normalized, count: (existing?.count ?? 0) + 1 });
      const topic = classifyQuestion(normalized);
      topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1);
    }
  }

  const trend: DailyQuestionStat[] = [];
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - offset);
    const key = dayKey(date);
    trend.push({ date: key, questions: questionsByDay.get(key) ?? 0 });
  }

  return {
    conditionTrends: [...conditionPeriods.values()].map((row) => ({ ...row, change: row.current - row.previous })).sort((a, b) => b.current - a.current),
    conditions: [...conditions.values()].sort((a, b) => b.questions - a.questions || b.consultations - a.consultations || a.name.localeCompare(b.name)),
    trend,
    popularQuestions: [...popularQuestions.values()].sort((a, b) => b.count - a.count || a.question.localeCompare(b.question)).slice(0, 8),
    topics: QUESTION_TOPICS.map((topic) => ({ topic, count: topicCounts.get(topic) ?? 0 })).filter((item) => item.count > 0).sort((a, b) => b.count - a.count),
  };
}
