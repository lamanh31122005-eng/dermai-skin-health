import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  LayoutDashboard,
  Loader2,
  LockKeyhole,
  LogIn,
  LogOut,
  RotateCcw,
  Send,
  ShieldAlert,
  Stethoscope,
  SwitchCamera,
  Upload,
  VideoOff,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Logo } from "@/components/Logo";
import { analyzeSkin, askDoctor, getQuota } from "@/lib/dermai.functions";
import { saveAnalysisHistory } from "@/lib/dashboard.functions";
import { getMyAccount } from "@/lib/account.functions";
import { dashboardPath } from "@/lib/account";
import { clampConfidence, preprocessImage, remainingQuota, RISK_INFO, type AnalysisResult } from "@/lib/dermai";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Sàng lọc da bằng AI không cần đăng nhập - DermAI" },
      { name: "description", content: "Tải hoặc chụp ảnh vùng da, mô tả triệu chứng và nhận giải thích sàng lọc cùng hướng dẫn bước tiếp theo bằng AI." },
      { property: "og:title", content: "Sàng lọc da bằng AI - DermAI" },
      { property: "og:description", content: "Sàng lọc tham khảo không cần đăng nhập; chỉ đăng nhập khi cần hỏi Bác sĩ AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AppPage,
});

const DISCLAIMER = "Hệ thống chỉ mang tính chất sàng lọc tham khảo, không thay thế cho chẩn đoán lâm sàng của bác sĩ chuyên khoa da liễu.";

function GuideFrame() {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <div className="relative aspect-square w-[80%] max-w-[80%] rounded-2xl border-2 border-dashed border-primary-foreground/90 shadow-[0_0_0_9999px_color-mix(in_oklab,var(--foreground)_45%,transparent)]">
        <span className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-foreground/90" />
        <span className="absolute -bottom-7 left-0 right-0 text-center text-xs font-medium text-primary-foreground">Đặt vùng da tổn thương vào giữa khung</span>
      </div>
    </div>
  );
}

function AppPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fetchQuota = useServerFn(getQuota);
  const fetchAccount = useServerFn(getMyAccount);
  const analyze = useServerFn(analyzeSkin);
  const ask = useServerFn(askDoctor);
  const saveHistory = useServerFn(saveAnalysisHistory);

  const [userId, setUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const quota = useQuery({
    queryKey: ["quota", userId],
    queryFn: () => fetchQuota(),
    enabled: Boolean(userId),
  });
  const account = useQuery({
    queryKey: ["my-account", userId],
    queryFn: () => fetchAccount(),
    enabled: Boolean(userId),
  });
  const used = userId ? (quota.data?.used ?? 0) : 0;
  const max = quota.data?.max ?? 15;
  const left = remainingQuota(used, max);
  const exhausted = Boolean(userId && quota.isSuccess && left === 0);
  const accountPath = dashboardPath(account.data?.roles ?? []);

  const [mode, setMode] = useState<"upload" | "camera">("upload");
  const [preview, setPreview] = useState<string | null>(null);
  const [symptoms, setSymptoms] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [historySaving, setHistorySaving] = useState(false);
  const [historySaved, setHistorySaved] = useState(false);
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<"idle" | "requesting" | "ready" | "error">("idle");
  const [cameraError, setCameraError] = useState("");
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraAttempt, setCameraAttempt] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUserId(data.session?.user.id ?? null);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUserId(session?.user.id ?? null);
      setAuthReady(true);
      if (!session) setChat([]);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    if (mode !== "camera" || preview) {
      stopCamera();
      setCameraStatus("idle");
      return;
    }
    let cancelled = false;
    setCameraStatus("requesting");
    setCameraError("");

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Trình duyệt này không hỗ trợ camera trực tiếp. Hãy dùng HTTPS hoặc chọn Tải ảnh lên.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("Không thể hiển thị camera. Vui lòng thử lại.");
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setCameraStatus("ready");
      } catch (error) {
        if (cancelled) return;
        stopCamera();
        setCameraStatus("error");
        const name = error instanceof DOMException ? error.name : "";
        setCameraError(
          name === "NotAllowedError"
            ? "Bạn chưa cấp quyền camera. Hãy cho phép trong phần cài đặt trình duyệt rồi thử lại."
            : name === "NotFoundError"
              ? "Không tìm thấy camera trên thiết bị này. Bạn vẫn có thể tải ảnh lên."
              : error instanceof Error
                ? error.message
                : "Không thể mở camera. Vui lòng thử lại hoặc tải ảnh lên.",
        );
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, preview, facingMode, cameraAttempt]);

  function onFile(file?: File): void {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Chỉ hỗ trợ ảnh .jpg, .jpeg, .png hoặc .webp");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        setPreview(preprocessImage(img, img.naturalWidth, img.naturalHeight));
        setResult(null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Không thể xử lý ảnh.");
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error("Không thể đọc ảnh này. Vui lòng chọn ảnh khác.");
    };
    img.src = url;
  }

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || cameraStatus !== "ready") return;
    try {
      setPreview(preprocessImage(video, video.videoWidth, video.videoHeight));
      stopCamera();
      setResult(null);
      setConsultationId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể chụp ảnh. Vui lòng thử lại.");
    }
  }

  function onDoctorError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("QUOTA_EXCEEDED")) {
      toast.error("Bạn đã dùng hết 15 lượt hỏi trong tháng này. Hạn mức sẽ được làm mới vào đầu tháng sau.");
    } else {
      toast.error(message || "Có lỗi xảy ra");
    }
    qc.invalidateQueries({ queryKey: ["quota", userId] });
  }

  async function runAnalysis() {
    if (!preview || symptoms.trim().length < 3) return;
    setBusy(true);
    setResult(null);
    setHistorySaved(false);
    try {
      const response = await analyze({ data: { image: preview, symptoms } });
      setResult(response.result);
      setChat([]);
      setConsultationId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể phân tích lúc này. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function saveResultToHistory() {
    if (!result || !userId || historySaved) return;
    setHistorySaving(true);
    try {
      await saveHistory({ data: { result, notes: symptoms } });
      setHistorySaved(true);
      await qc.invalidateQueries({ queryKey: ["user-dashboard"] });
      toast.success("Đã lưu kết quả và ghi chú vào lịch sử của bạn.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể lưu kết quả.");
    } finally {
      setHistorySaving(false);
    }
  }

  async function sendQuestion(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || !userId) return;
    const next = [...chat, { role: "user" as const, content: trimmed }];
    setChat(next);
    setQuestion("");
    setAsking(true);
    try {
      const context = result
        ? `${result.top.name} (${clampConfidence(result.top.confidence)}%), rủi ro ${RISK_INFO[result.risk].label}. Triệu chứng người dùng mô tả: ${symptoms}`
        : undefined;
      const response = await ask({
        data: {
          messages: next,
          context,
          consultationId: consultationId ?? undefined,
          conditionName: result?.top.name,
          symptoms: result ? symptoms : undefined,
          risk: result?.risk,
        },
      });
      setConsultationId(response.consultationId);
      setChat([...next, { role: "assistant", content: response.reply }]);
      await qc.invalidateQueries({ queryKey: ["user-dashboard"] });
      await qc.invalidateQueries({ queryKey: ["doctor-dashboard"] });
      await qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
    } catch (error) {
      setChat(chat);
      setQuestion(trimmed);
      onDoctorError(error);
    } finally {
      setAsking(false);
      qc.invalidateQueries({ queryKey: ["quota", userId] });
    }
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    setUserId(null);
    setChat([]);
    setConsultationId(null);
    toast.success("Đã đăng xuất. Bạn vẫn có thể tiếp tục sàng lọc với tư cách khách.");
  }

  const riskStyle = {
    low: "bg-success/10 border-success text-success",
    medium: "bg-warning/15 border-warning text-warning-foreground",
    high: "bg-destructive/10 border-destructive text-destructive",
  } as const;
  const riskDot = { low: "bg-success", medium: "bg-warning", high: "bg-destructive" } as const;

  return (
    <div className="min-h-screen bg-hero">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" aria-label="Về trang chủ DermAI"><Logo /></Link>
          <div className="flex items-center gap-3">
            {userId && (
              <div className="hidden w-52 sm:block">
                <div className="mb-1 text-xs font-medium">Lượt hỏi bác sĩ trong tháng: <span className="text-primary">còn {left}/{max}</span></div>
                <Progress value={(left / max) * 100} className="h-1.5" />
              </div>
            )}
            {authReady && (userId ? (
              <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Đăng xuất</span></Button>
            ) : (
              <Button asChild variant="outline" size="sm"><Link to="/auth"><LogIn className="h-4 w-4" />Đăng nhập để hỏi bác sĩ</Link></Button>
            ))}
          </div>
        </div>
        {userId && <div className="px-4 pb-2 text-xs font-medium sm:hidden">Lượt hỏi bác sĩ trong tháng: <span className="text-primary">còn {left}/{max}</span></div>}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold">Sàng lọc tổn thương da bằng AI</h1>
            <p className="mt-1 text-sm text-muted-foreground">Không cần đăng nhập · Không trừ lượt hỏi bác sĩ · Nhận giải thích và bước tiếp theo</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="h-4 w-4 text-primary" />Không lưu ảnh hoặc kết quả vào lịch sử tài khoản</div>
        </div>

        {exhausted && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-destructive bg-destructive/10 p-4 text-sm text-destructive">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div><b>Bạn đã dùng hết 15/15 lượt hỏi bác sĩ trong tháng này.</b> Bạn vẫn có thể sàng lọc ảnh; hạn mức hỏi sẽ được làm mới vào đầu tháng sau.</div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
          <div className="space-y-6">
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">1. Hình ảnh tổn thương</h2>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant={mode === "upload" ? "default" : "outline"} onClick={() => { setMode("upload"); setPreview(null); setResult(null); }}>
                  <Upload className="h-4 w-4" /> Tải ảnh lên
                </Button>
                <Button variant={mode === "camera" ? "default" : "outline"} onClick={() => { setMode("camera"); setPreview(null); setResult(null); }}>
                  <Camera className="h-4 w-4" /> Chụp trực tiếp
                </Button>
              </div>

              <div className="relative mt-4 aspect-square overflow-hidden rounded-2xl bg-muted">
                {preview ? (
                  <>
                    <img src={preview} alt="Ảnh vùng da đã chuẩn hóa" className="h-full w-full object-cover" />
                    {busy && <div className="animate-scan absolute left-0 right-0 h-1 bg-gradient-primary shadow-elegant" />}
                  </>
                ) : mode === "camera" ? (
                  <>
                    <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
                    {cameraStatus === "ready" && <GuideFrame />}
                    {cameraStatus === "requesting" && <div className="absolute inset-0 grid place-items-center bg-muted text-center"><div><Loader2 className="mx-auto h-9 w-9 animate-spin text-primary" /><p className="mt-3 text-sm font-medium">Đang xin quyền và khởi động camera...</p></div></div>}
                    {cameraStatus === "error" && <div className="absolute inset-0 grid place-items-center bg-muted p-6 text-center"><div><VideoOff className="mx-auto h-9 w-9 text-muted-foreground" /><p className="mt-3 max-w-xs text-sm text-muted-foreground">{cameraError}</p></div></div>}
                  </>
                ) : (
                  <button type="button" onClick={() => fileRef.current?.click()}
                    onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onFile(event.dataTransfer.files[0]); }}
                    className="flex h-full w-full flex-col items-center justify-center gap-3 border-2 border-dashed border-border text-muted-foreground transition hover:border-primary hover:text-primary">
                    <Upload className="h-10 w-10" />
                    <span className="font-medium">Nhấn hoặc kéo thả ảnh vào đây</span>
                    <span className="px-4 text-center text-xs">JPG, JPEG, PNG, WEBP · vùng tổn thương nên nằm giữa ảnh</span>
                  </button>
                )}
                <input ref={fileRef} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => onFile(event.target.files?.[0])} />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {mode === "camera" && !preview && (
                  <>
                    <Button variant="hero" className="flex-1" onClick={capture} disabled={cameraStatus !== "ready"}><Camera className="h-4 w-4" /> Chụp ảnh</Button>
                    <Button variant="outline" onClick={() => setFacingMode((current) => current === "environment" ? "user" : "environment")} disabled={cameraStatus !== "ready"}><SwitchCamera className="h-4 w-4" /> Đổi camera</Button>
                    {cameraStatus === "error" && <Button variant="outline" onClick={() => setCameraAttempt((attempt) => attempt + 1)}><RotateCcw className="h-4 w-4" /> Thử lại</Button>}
                    <Button variant="ghost" onClick={() => setMode("upload")}><VideoOff className="h-4 w-4" /> Tắt camera</Button>
                  </>
                )}
                {preview && <Button variant="outline" onClick={() => { setPreview(null); setResult(null); setConsultationId(null); }} disabled={busy}><RotateCcw className="h-4 w-4" /> Chọn lại</Button>}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Mẹo: chụp gần, đủ sáng, không dùng đèn flash chói và giữ vùng da nằm trong khung.</p>
            </section>

            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">2. Mô tả triệu chứng</h2>
              <p className="mt-1 text-sm text-muted-foreground">Cho AI biết thời gian xuất hiện, cảm giác ngứa/đau và những thay đổi gần đây.</p>
              <Textarea
                value={symptoms}
                onChange={(event) => { setSymptoms(event.target.value); setResult(null); }}
                rows={5}
                maxLength={2000}
                disabled={busy}
                className="mt-4 resize-none"
                placeholder="Ví dụ: Vùng da đỏ xuất hiện 5 ngày, ngứa nhiều về đêm, có vảy nhỏ và lan rộng dần..."
              />
              <div className="mt-1 text-right text-xs text-muted-foreground">{symptoms.length}/2.000</div>
              <Button variant="hero" className="mt-3 w-full" onClick={runAnalysis} disabled={busy || !preview || symptoms.trim().length < 3}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Stethoscope className="h-4 w-4" />}
                {busy ? "Đang sàng lọc..." : "Tạo giải thích sàng lọc bằng AI"}
              </Button>
              {!preview && <p className="mt-2 text-center text-xs text-muted-foreground">Hãy thêm ảnh ở bước 1 trước khi phân tích.</p>}
              {preview && symptoms.trim().length < 3 && <p className="mt-2 text-center text-xs text-muted-foreground">Nhập ít nhất 3 ký tự mô tả triệu chứng.</p>}
            </section>
          </div>

          <div className="space-y-6">
            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="text-lg font-semibold">3. Giải thích sàng lọc và bước tiếp theo</h2>
              {busy ? (
                <div className="flex flex-col items-center gap-3 py-14 text-center">
                  <Loader2 className="h-10 w-10 animate-spin text-primary" />
                  <p className="font-medium">AI đang kết hợp hình ảnh và triệu chứng...</p>
                  <p className="text-xs text-muted-foreground">Đang tạo giải thích, mức ưu tiên và hướng dẫn phù hợp</p>
                </div>
              ) : result ? (
                <div className="mt-4 space-y-4">
                  {!result.is_skin_image && (
                    <div className="flex gap-2 rounded-xl bg-warning/15 p-3 text-sm text-warning-foreground"><AlertTriangle className="h-4 w-4 shrink-0" /> {result.image_quality}</div>
                  )}
                  <div className="rounded-xl border bg-secondary p-3 text-sm text-secondary-foreground">
                    <div className="font-semibold">
                      {result.clinicalComparisonStatus === "pending"
                        ? "So sánh lâm sàng: đang chờ"
                        : "Đã có ảnh mẫu được bác sĩ gán nhãn"}
                    </div>
                    <p className="mt-1 text-xs">
                      {result.clinicalComparisonStatus === "pending"
                        ? "Chưa có ảnh mẫu được bác sĩ gán nhãn; kết quả hiện tại là sàng lọc AI độc lập."
                        : "Ảnh mẫu chỉ dùng làm tham khảo few-shot; hệ thống chưa được kiểm định lâm sàng."}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Nhóm sàng lọc gợi ý</div>
                    <div className="mt-1 flex items-end justify-between gap-3">
                      <h3 className="text-2xl font-bold">{result.top.name}</h3>
                      <span className="text-2xl font-bold text-primary">{clampConfidence(result.top.confidence)}%</span>
                    </div>
                    <Progress value={clampConfidence(result.top.confidence)} className="mt-2 h-2" />
                    <p className="mt-1 text-xs text-muted-foreground">Mức phù hợp ước tính của AI, chưa được hiệu chuẩn lâm sàng.</p>
                  </div>
                  <div className={`flex items-start gap-3 rounded-xl border-l-4 p-3 ${riskStyle[result.risk]}`}>
                    <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${riskDot[result.risk]}`} />
                    <div><div className="font-semibold">Mức ưu tiên: {RISK_INFO[result.risk].label}</div><div className="text-sm opacity-90">{RISK_INFO[result.risk].hint}</div></div>
                  </div>
                  {result.differentials.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">Khả năng khác cần cân nhắc</div>
                      {result.differentials.map((differential) => (
                        <div key={differential.name} className="flex items-center gap-3 text-sm">
                          <span className="w-44 truncate">{differential.name}</span>
                          <Progress value={clampConfidence(differential.confidence)} className="h-1.5 flex-1" />
                          <span className="w-10 text-right text-muted-foreground">{clampConfidence(differential.confidence)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div>
                    <div className="mb-1 text-sm font-semibold">Vì sao hệ thống đưa ra gợi ý này?</div>
                    <p className="whitespace-pre-wrap text-sm text-muted-foreground">{result.description}</p>
                  </div>
                  <div className="rounded-xl bg-secondary p-4">
                    <div className="mb-2 text-sm font-semibold text-secondary-foreground">Bước tiếp theo bạn nên làm</div>
                    <ol className="list-decimal space-y-2 pl-5 text-sm text-secondary-foreground">{result.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}</ol>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><div className="mb-1 text-sm font-semibold">Dấu hiệu từ ảnh và triệu chứng của bạn</div><ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{result.symptoms.map((symptom) => <li key={symptom}>{symptom}</li>)}</ul></div>
                    <div className="text-sm text-muted-foreground">Nếu sốt cao, đau tăng nhanh, sưng lan rộng, chảy mủ hoặc tổn thương thay đổi nhanh, hãy đi khám trực tiếp thay vì chờ kết quả AI.</div>
                  </div>
                  {userId ? (
                    <div className="border-t pt-4">
                      <Button
                        type="button"
                        variant={historySaved ? "outline" : "hero"}
                        onClick={saveResultToHistory}
                        disabled={historySaving || historySaved}
                      >
                        <BookmarkPlus className="h-4 w-4" />
                        {historySaving
                          ? "Đang lưu..."
                          : historySaved
                            ? "Đã lưu trong lịch sử"
                            : "Lưu kết quả vào lịch sử"}
                      </Button>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Chỉ lưu kết quả và ghi chú triệu chứng vào tài khoản của bạn; ảnh không được lưu.
                      </p>
                    </div>
                  ) : (
                    <p className="border-t pt-4 text-sm text-muted-foreground">
                      <Link to="/auth" className="font-medium text-primary underline">
                        Đăng nhập
                      </Link>{" "}
                      để lưu kết quả và ghi chú vào lịch sử cá nhân.
                    </p>
                  )}
                </div>
              ) : (
                <p className="py-14 text-center text-sm text-muted-foreground">Chưa có kết quả. Hãy thêm ảnh và mô tả triệu chứng, sau đó bấm “Tạo giải thích sàng lọc bằng AI”.</p>
              )}
              <p className="mt-4 rounded-xl bg-secondary p-3 text-xs italic text-secondary-foreground">⚠️ {DISCLAIMER}</p>
            </section>

            <section className="rounded-3xl border bg-card p-5 shadow-card">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Stethoscope className="h-5 w-5 text-primary" /> 4. Hỏi Bác sĩ AI</h2>
              {!userId ? (
                <div className="mt-4 rounded-2xl bg-secondary p-5 text-center">
                  <LockKeyhole className="mx-auto h-7 w-7 text-primary" />
                  <h3 className="mt-3 font-semibold">Chỉ cần đăng nhập khi bạn muốn hỏi thêm</h3>
                  <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Tài khoản giúp bảo vệ cuộc trò chuyện và quản lý tối đa 15 câu hỏi bác sĩ mỗi tháng. Sàng lọc ảnh luôn không cần đăng nhập.</p>
                  <Button asChild variant="hero" className="mt-4"><Link to="/auth"><LogIn className="h-4 w-4" />Đăng nhập để hỏi bác sĩ</Link></Button>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">Mỗi câu hỏi dùng 1 lượt; còn {left}/{max} lượt trong tháng này.</p>
                  <div className="mt-3 max-h-80 space-y-3 overflow-y-auto">
                    {chat.length === 0 && <p className="text-sm text-muted-foreground">Ví dụ: “Tôi nên theo dõi dấu hiệu nào?”, “Khi nào cần đi khám?”</p>}
                    {chat.map((message, index) => (
                      <div key={index} className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${message.role === "user" ? "ml-8 bg-primary text-primary-foreground" : "mr-8 bg-muted"}`}>{message.content}</div>
                    ))}
                    {asking && <div className="mr-8 flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Bác sĩ AI đang trả lời...</div>}
                  </div>
                  <form onSubmit={sendQuestion} className="mt-3 flex gap-2">
                    <Textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} maxLength={2000}
                      placeholder={exhausted ? "Bạn đã hết lượt hỏi trong tháng" : "Nhập câu hỏi của bạn..."} disabled={exhausted || asking} className="resize-none" />
                    <Button type="submit" variant="hero" aria-label="Gửi câu hỏi" disabled={exhausted || asking || !question.trim()} className="h-auto"><Send className="h-4 w-4" /></Button>
                  </form>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
