import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  ImagePlus,
  MessageSquareText,
  Send,
  Stethoscope,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { DashboardError, DashboardLoading, DashboardShell } from "@/components/DashboardShell";
import { ConsultationView, STATUS_LABELS } from "@/components/ConsultationView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getDoctorDashboard, replyAsDoctor } from "@/lib/dashboard.functions";
import { buildDoctorAnalytics } from "@/lib/doctor-analytics";
import { FEW_SHOT_LABELS, FEW_SHOT_OTHER_LABEL } from "@/lib/few-shot";
import {
  getFewShotReviewImage,
  getFewShotExamples,
  reviewFewShotExample,
  submitFewShotExample,
} from "@/lib/few-shot.functions";
import { RISK_INFO } from "@/lib/dermai";
import { DiseaseTrends } from "@/components/ClinicalHistory";

function FewShotDrafts() {
  const queryClient = useQueryClient();
  const fetchExamples = useServerFn(getFewShotExamples);
  const fetchReviewImage = useServerFn(getFewShotReviewImage);
  const uploadExample = useServerFn(submitFewShotExample);
  const decideReview = useServerFn(reviewFewShotExample);
  const { data, error, isLoading } = useQuery({
    queryKey: ["few-shot-examples"],
    queryFn: fetchExamples,
    refetchInterval: 15000,
  });
  const [image, setImage] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [source, setSource] = useState("");
  const [license, setLicense] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState<string | null>(null);
  const [reviewImages, setReviewImages] = useState<Record<string, string>>({});
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  function chooseImage(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Chỉ hỗ trợ ảnh JPG hoặc PNG.");
      return;
    }
    if (file.size > 4_000_000) {
      toast.error("Ảnh mẫu không được vượt quá 4 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast.error("Không thể đọc ảnh này.");
        return;
      }
      setImage(reader.result);
    };
    reader.onerror = () => toast.error("Không thể đọc ảnh này.");
    reader.readAsDataURL(file);
  }

async function submitExample(event: React.FormEvent) {
  event.preventDefault();
  if (!image || !label || !source.trim() || !license.trim()) return;

  if (
    label === FEW_SHOT_OTHER_LABEL &&
    (customLabel.trim().length < 2 || customLabel.trim().length > 160)
  ) {
    return;
  }

  setBusy(true);
  try {
    await uploadExample({
      data: {
        image,
        label,
        ...(label === FEW_SHOT_OTHER_LABEL
          ? { customLabel: customLabel.trim() }
          : {}),
        source: source.trim(),
        license: license.trim(),
      },
    });

    setImage(null);
    setLabel("");
    setCustomLabel("");
    setSource("");
    setLicense("");
    if (fileInput.current) fileInput.current.value = "";
    await queryClient.invalidateQueries({ queryKey: ["few-shot-examples"] });
    toast.success("Đã tải ảnh lên kho riêng tư; ảnh đang chờ duyệt.");
  } catch (uploadError) {
    toast.error(
      uploadError instanceof Error ? uploadError.message : "Không thể tải ảnh mẫu lên.",
    );
  } finally {
    setBusy(false);
  }
}

  async function submitReview(id: string, decision: "approved" | "rejected") {
    setReviewBusy(id);
    try {
      await decideReview({
        data: {
          id,
          decision,
          ...(decision === "rejected" ? { reason: rejectionReasons[id] ?? "" } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["few-shot-examples"] });
      toast.success(decision === "approved" ? "Đã duyệt ảnh mẫu." : "Đã từ chối ảnh mẫu.");
    } catch (reviewError) {
      toast.error(
        reviewError instanceof Error ? reviewError.message : "Không thể cập nhật duyệt ảnh.",
      );
    } finally {
      setReviewBusy(null);
    }
  }

  async function toggleReviewImage(id: string) {
    if (reviewImages[id]) {
      setReviewImages((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    setImageBusy(id);
    try {
      const { imageDataUrl } = await fetchReviewImage({ data: { id } });
      setReviewImages((current) => ({ ...current, [id]: imageDataUrl }));
    } catch (imageError) {
      toast.error(imageError instanceof Error ? imageError.message : "Không thể mở ảnh mẫu.");
    } finally {
      setImageBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm">
        <h2 className="font-semibold">Kho ảnh mẫu riêng tư</h2>
        <p className="mt-1 text-muted-foreground">
          Ảnh tải lên ở trạng thái chờ duyệt. Chỉ ảnh được reviewer phê duyệt mới có thể được dùng
          làm few-shot và gửi tới dịch vụ AI đang cấu hình trong các lần phân tích; ảnh đang chờ
          hoặc bị từ chối không được gửi tới AI.
        </p>
        <p className="mt-2 text-muted-foreground">
          Ảnh không có URL công khai. Chỉ tải ảnh được phép sử dụng và không chứa thông tin nhận
          dạng.
        </p>
        {data && (
          <p className="mt-2 text-muted-foreground">
            {data.canReview
              ? "Tài khoản của bạn có quyền reviewer; không thể tự duyệt ảnh do chính mình gửi."
              : "Bạn chỉ xem được ảnh mẫu do chính mình gửi."}
          </p>
        )}
      </section>

      <section className="rounded-3xl border bg-card p-5 shadow-card">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ImagePlus className="h-5 w-5 text-primary" />
          Tải ảnh mẫu lên để duyệt
        </h2>
        <form onSubmit={submitExample} className="mt-4 grid gap-4 md:grid-cols-2 md:items-end">
          <div className="space-y-2">
            <label htmlFor="few-shot-image" className="text-sm font-medium">
              Ảnh JPG hoặc PNG
            </label>
            <Input
              id="few-shot-image"
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png"
              onChange={(event) => chooseImage(event.target.files?.[0])}
            />
          </div>
            <div className="space-y-2">
              <label htmlFor="few-shot-label" className="text-sm font-medium">
                Nhãn đề xuất
              </label>
              <Select
                value={label}
                onValueChange={(value) => {
                  setLabel(value);
                  if (value !== FEW_SHOT_OTHER_LABEL) setCustomLabel("");
                }}
              >
                <SelectTrigger id="few-shot-label" aria-label="Chọn nhãn cho ảnh mẫu">
                  <SelectValue placeholder="Chọn nhãn cụ thể" />
                </SelectTrigger>
                <SelectContent>
                  {FEW_SHOT_LABELS.map((fewShotLabel) => (
                    <SelectItem key={fewShotLabel} value={fewShotLabel}>
                      {fewShotLabel}
                    </SelectItem>
                  ))}
                  <SelectItem value={FEW_SHOT_OTHER_LABEL}>Khác</SelectItem>
                </SelectContent>
              </Select>
            
              {label === FEW_SHOT_OTHER_LABEL && (
                <div className="pt-2">
                  <label htmlFor="few-shot-custom-label" className="text-sm font-medium">
                    Tên loại bệnh
                  </label>
                  <Input
                    id="few-shot-custom-label"
                    className="mt-2"
                    value={customLabel}
                    onChange={(event) => setCustomLabel(event.target.value)}
                    maxLength={160}
                    required
                    placeholder="Nhập tên loại bệnh hoặc da liễu"
                  />
                </div>
              )}
            </div>
          <div className="space-y-2">
            <label htmlFor="few-shot-source" className="text-sm font-medium">
              Nguồn ảnh
            </label>
            <Input
              id="few-shot-source"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              maxLength={1000}
              required
              placeholder="URL hoặc thông tin nguồn"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="few-shot-license" className="text-sm font-medium">
              Giấy phép sử dụng
            </label>
            <Input
              id="few-shot-license"
              value={license}
              onChange={(event) => setLicense(event.target.value)}
              maxLength={500}
              required
              placeholder="Ví dụ: Public Domain, CC BY-SA 3.0"
            />
          </div>
          <Button
            type="submit"
            variant="hero"
            disabled={busy || !image || !label || (label === FEW_SHOT_OTHER_LABEL && customLabel.trim().length < 2) || !source.trim() || !license.trim()}
          >
            {busy ? "Đang tải lên..." : "Gửi chờ duyệt"}
          </Button>
        </form>

        {image && (
          <div className="mt-4 max-w-xs overflow-hidden rounded-xl border">
            <img
              src={image}
              alt="Xem trước ảnh mẫu"
              className="aspect-square w-full object-cover"
            />
          </div>
        )}
      </section>

      <section className="rounded-3xl border bg-card p-5 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Ảnh mẫu và trạng thái duyệt</h2>
          <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            {data?.examples.length ?? 0} ảnh
          </span>
        </div>
        {isLoading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Đang tải ảnh mẫu...</p>
        ) : error || !data ? (
          <p className="py-10 text-center text-sm text-destructive">
            {error instanceof Error ? error.message : "Không thể tải ảnh mẫu."}
          </p>
        ) : data.examples.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Chưa có ảnh mẫu trong danh sách bạn được phép xem.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.examples.map((example) => (
              <article key={example.id} className="overflow-hidden rounded-2xl border">
                <div className="space-y-2 p-4">
                  <div className="font-semibold">{example.label}</div>
                  <div className="text-xs text-muted-foreground">Nguồn: {example.source}</div>
                  <div className="text-xs text-muted-foreground">Giấy phép: {example.license}</div>
                  <div className="text-xs text-muted-foreground">
                    Tải lên lúc{" "}
                    {new Intl.DateTimeFormat("vi-VN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(example.createdAt))}
                  </div>
                  <div className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground inline-block">
                    {example.status === "pending"
                      ? "Chờ duyệt"
                      : example.status === "approved"
                        ? "Đã duyệt"
                        : "Đã từ chối"}
                  </div>
                  {example.rejectionReason && (
                    <p className="text-sm text-destructive">
                      Lý do từ chối: {example.rejectionReason}
                    </p>
                  )}
                  {example.status === "pending" &&
                    (data.canReview || example.uploadedByCurrentUser) && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={imageBusy === example.id}
                          onClick={() => void toggleReviewImage(example.id)}
                        >
                          {imageBusy === example.id
                            ? "Đang tải ảnh..."
                            : reviewImages[example.id]
                              ? "Ẩn ảnh"
                              : "Xem ảnh riêng tư"}
                        </Button>
                        {reviewImages[example.id] && (
                          <img
                            src={reviewImages[example.id]}
                            alt={`Ảnh mẫu chờ duyệt: ${example.label}`}
                            className="aspect-square w-full rounded-xl object-contain"
                          />
                        )}
                      </>
                    )}
                  {data.canReview &&
                    example.status === "pending" &&
                    !example.uploadedByCurrentUser && (
                      <div className="space-y-2 border-t pt-3">
                        <Button
                          type="button"
                          variant="hero"
                          size="sm"
                          disabled={reviewBusy === example.id}
                          onClick={() => void submitReview(example.id, "approved")}
                        >
                          Duyệt ảnh
                        </Button>
                        <Input
                          aria-label={`Lý do từ chối ảnh ${example.label}`}
                          value={rejectionReasons[example.id] ?? ""}
                          onChange={(event) =>
                            setRejectionReasons((current) => ({
                              ...current,
                              [example.id]: event.target.value,
                            }))
                          }
                          maxLength={1000}
                          placeholder="Lý do từ chối (bắt buộc)"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            reviewBusy === example.id ||
                            (rejectionReasons[example.id] ?? "").trim().length < 2
                          }
                          onClick={() => void submitReview(example.id, "rejected")}
                        >
                          Từ chối ảnh
                        </Button>
                      </div>
                    )}
                  {example.status === "pending" && !data.canReview && (
                    <p className="text-xs text-muted-foreground">
                      Đang chờ bác sĩ reviewer xem xét.
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/doctor")({
  head: () => ({
    meta: [
      { title: "Bảng điều khiển bác sĩ - DermAI" },
      {
        name: "description",
        content: "Theo dõi tư vấn theo bệnh, phân tích xu hướng và phản hồi người dùng DermAI.",
      },
      { property: "og:title", content: "Bảng điều khiển bác sĩ - DermAI" },
      {
        property: "og:description",
        content: "Khu vực bác sĩ theo dõi, thống kê và phản hồi tư vấn da liễu.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DoctorDashboard,
});

function DoctorDashboard() {
  const queryClient = useQueryClient();
  const fetchDashboard = useServerFn(getDoctorDashboard);
  const sendReply = useServerFn(replyAsDoctor);
  const { data, error, isLoading } = useQuery({
    queryKey: ["doctor-dashboard"],
    queryFn: fetchDashboard,
    refetchInterval: 15000,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [condition, setCondition] = useState("all");
  const [tab, setTab] = useState("conversations");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const analytics = useMemo(() => buildDoctorAnalytics(data?.consultations ?? []), [data]);

  useEffect(() => {
    if (!selectedId && data?.consultations[0]) setSelectedId(data.consultations[0].id);
  }, [data, selectedId]);

  if (isLoading) return <DashboardLoading />;
  if (error || !data) return <DashboardError message={error?.message ?? ""} />;
  const filtered =
    condition === "all"
      ? data.consultations
      : data.consultations.filter((item) => (item.conditionName || "Chưa xác định") === condition);
  const selected = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const open = data.consultations.filter((item) => item.status === "open").length;
  const doctorReplies = data.consultations.reduce(
    (total, item) => total + item.messages.filter((message) => message.kind === "doctor").length,
    0,
  );
  const maxDaily = Math.max(1, ...analytics.trend.map((item) => item.questions));

  async function submitReply(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || reply.trim().length < 2) return;
    setSending(true);
    try {
      await sendReply({ data: { consultationId: selected.id, body: reply } });
      setReply("");
      await queryClient.invalidateQueries({ queryKey: ["doctor-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["user-dashboard"] });
      toast.success("Đã gửi phản hồi cho người dùng.");
    } catch (replyError) {
      toast.error(replyError instanceof Error ? replyError.message : "Không thể gửi phản hồi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <DashboardShell
      title="Bảng điều khiển bác sĩ"
      subtitle="Theo dõi hỏi AI theo bệnh, phân tích xu hướng và phản hồi trực tiếp."
      roles={["doctor"]}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-5 shadow-card">
          <div className="text-sm text-muted-foreground">Tổng cuộc tư vấn</div>
          <div className="mt-2 text-3xl font-bold">{data.consultations.length}</div>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-card">
          <div className="text-sm text-muted-foreground">Đang chờ theo dõi</div>
          <div className="mt-2 text-3xl font-bold text-warning-foreground">{open}</div>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-card">
          <div className="text-sm text-muted-foreground">Nhóm bệnh được hỏi</div>
          <div className="mt-2 text-3xl font-bold text-primary">{analytics.conditions.length}</div>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-card">
          <div className="text-sm text-muted-foreground">Phản hồi bác sĩ đã gửi</div>
          <div className="mt-2 text-3xl font-bold text-success">{doctorReplies}</div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList>
          <TabsTrigger value="conversations">
            <MessageSquareText className="h-4 w-4" />
            Hội thoại
          </TabsTrigger>
          <TabsTrigger value="analytics">
            <BarChart3 className="h-4 w-4" />
            Phân tích & xu hướng
          </TabsTrigger>
          <TabsTrigger value="few-shot">
            <ImagePlus className="h-4 w-4" />
            Ảnh mẫu few-shot
          </TabsTrigger>
        </TabsList>
        <TabsContent value="few-shot">
          <FewShotDrafts />
        </TabsContent>
        <TabsContent value="conversations">
          <section className="rounded-3xl border bg-card p-5 shadow-card">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="text-lg font-semibold">Lịch sử hỏi AI theo từng bệnh</h2>
              <Select value={condition} onValueChange={setCondition}>
                <SelectTrigger className="w-full sm:w-64" aria-label="Lọc theo nhóm bệnh">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả nhóm bệnh</SelectItem>
                  {analytics.conditions.map((item) => (
                    <SelectItem key={item.name} value={item.name}>
                      {item.name} ({item.questions})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {filtered.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Chưa có cuộc tư vấn nào trong nhóm này.
              </p>
            ) : (
              <div className="mt-4 grid gap-5 lg:grid-cols-[18rem_1fr]">
                <div className="max-h-[38rem] space-y-2 overflow-y-auto">
                  {filtered.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${selected?.id === item.id ? "border-primary bg-secondary" : "hover:bg-muted"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{item.patientName}</span>
                        <span className="shrink-0 text-xs text-primary">
                          {STATUS_LABELS[item.status]}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-muted-foreground">
                        {item.conditionName || "Chưa xác định"}
                        {item.risk ? ` · ${RISK_INFO[item.risk].label}` : ""}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {item.messages.at(-1)?.body ?? "Chưa có nội dung"}
                      </p>
                    </button>
                  ))}
                </div>
                <div>
                  {selected ? (
                    <>
                      <div className="mb-4 flex items-center gap-2 border-b pb-3">
                        <Stethoscope className="h-5 w-5 text-primary" />
                        <div>
                          <div className="font-semibold">{selected.patientName}</div>
                          <div className="text-xs text-muted-foreground">
                            {selected.conditionName || "Chưa xác định"} · Cập nhật{" "}
                            {new Intl.DateTimeFormat("vi-VN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(selected.updatedAt))}
                          </div>
                        </div>
                      </div>
                      <ConsultationView consultation={selected} doctorMode />
                      <form onSubmit={submitReply} className="mt-5 border-t pt-4">
                        <label htmlFor="doctor-reply" className="text-sm font-semibold">
                          Phản hồi trực tiếp
                        </label>
                        <Textarea
                          id="doctor-reply"
                          value={reply}
                          onChange={(event) => setReply(event.target.value)}
                          rows={4}
                          maxLength={4000}
                          className="mt-2 resize-none"
                          placeholder="Nhập hướng dẫn phù hợp, lưu ý theo dõi hoặc khuyến nghị thăm khám..."
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          Phản hồi sẽ xuất hiện trong lịch sử tư vấn của người dùng.
                        </p>
                        <Button
                          type="submit"
                          variant="hero"
                          className="mt-3"
                          disabled={sending || reply.trim().length < 2}
                        >
                          <Send className="h-4 w-4" />
                          {sending ? "Đang gửi..." : "Gửi phản hồi"}
                        </Button>
                      </form>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Chọn một cuộc tư vấn để xem.</p>
                  )}
                </div>
              </div>
            )}
          </section>
        </TabsContent>
        <TabsContent value="analytics">
          <DiseaseTrends consultations={data.consultations} />
          <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <TrendingUp className="h-5 w-5 text-primary" />
                Xu hướng câu hỏi 7 ngày
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Số câu hỏi người dùng gửi cho Bác sĩ AI theo ngày.
              </p>
              <div className="mt-8 flex h-44 items-end justify-between gap-3 border-b pb-1">
                {analytics.trend.map((item) => (
                  <div
                    key={item.date}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                  >
                    <span className="text-xs font-semibold">{item.questions}</span>
                    <div
                      className="w-full max-w-12 rounded-t-lg bg-primary/80"
                      style={{
                        height: `${Math.max(item.questions ? 12 : 2, (item.questions / maxDaily) * 120)}px`,
                      }}
                    />
                    <span className="text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat("vi-VN", {
                        day: "2-digit",
                        month: "2-digit",
                        timeZone: "UTC",
                      }).format(new Date(`${item.date}T00:00:00Z`))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Chủ đề câu hỏi phổ biến</h2>
              <div className="mt-4 space-y-3">
                {analytics.topics.length ? (
                  analytics.topics.map((item) => (
                    <div key={item.topic}>
                      <div className="mb-1 flex justify-between gap-3 text-sm">
                        <span>{item.topic}</span>
                        <span className="font-semibold">{item.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${(item.count / Math.max(1, analytics.topics[0]?.count ?? 1)) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Chưa có dữ liệu câu hỏi.
                  </p>
                )}
              </div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Thống kê theo nhóm bệnh</h2>
              <div className="mt-4 space-y-3">
                {analytics.conditions.length ? (
                  analytics.conditions.map((item) => (
                    <button
                      type="button"
                      key={item.name}
                      onClick={() => {
                        setCondition(item.name);
                        setTab("conversations");
                      }}
                      className="w-full rounded-xl border p-3 text-left hover:bg-muted"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium">{item.name}</span>
                        <span className="text-sm text-primary">{item.questions} câu hỏi</span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {item.consultations} cuộc tư vấn · Xem lịch sử
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Chưa có dữ liệu bệnh lý.
                  </p>
                )}
              </div>
            </section>
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">Câu hỏi lặp lại nhiều nhất</h2>
              <div className="mt-4 space-y-2">
                {analytics.popularQuestions.length ? (
                  analytics.popularQuestions.map((item) => (
                    <div
                      key={item.question.toLocaleLowerCase("vi")}
                      className="flex items-start justify-between gap-3 rounded-xl bg-muted p-3 text-sm"
                    >
                      <span>{item.question}</span>
                      <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
                        {item.count} lần
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Chưa có dữ liệu câu hỏi.
                  </p>
                )}
              </div>
            </section>
          </div>
        </TabsContent>
      </Tabs>
    </DashboardShell>
  );
}
