import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Upload, Camera, Loader2, LogOut, Send, RotateCcw, AlertTriangle, Stethoscope, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Logo } from "@/components/Logo";
import { analyzeSkin, askDoctor, getQuota } from "@/lib/dermai.functions";
import { clampConfidence, preprocessImage, remainingQuota, RISK_INFO, type AnalysisResult } from "@/lib/dermai";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "Phân tích da - DermAI" },
      { name: "description", content: "Tải lên hoặc chụp ảnh vùng da để AI phân tích và hỏi Bác sĩ AI." },
      { property: "og:title", content: "Phân tích da - DermAI" },
      { property: "og:description", content: "Không gian phân tích ảnh da bằng AI của DermAI." },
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
  const analyze = useServerFn(analyzeSkin);
  const ask = useServerFn(askDoctor);
  const quota = useQuery({ queryKey: ["quota"], queryFn: () => fetchQuota() });
  const used = quota.data?.used ?? 0;
  const max = quota.data?.max ?? 15;
  const left = remainingQuota(used, max);
  const exhausted = quota.isSuccess && left === 0;

  const [mode, setMode] = useState<"upload" | "camera">("upload");
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    if (mode !== "camera" || preview) return;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => toast.error("Không thể mở camera. Hãy cấp quyền camera hoặc chọn Tải ảnh lên."));
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, preview]);

  function onFile(f?: File): void {
    if (!f) return;
    if (!["image/jpeg", "image/png"].includes(f.type)) { toast.error("Chỉ hỗ trợ ảnh .jpg, .jpeg, .png"); return; }
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      setPreview(preprocessImage(img, img.naturalWidth, img.naturalHeight));
      URL.revokeObjectURL(url);
    };
    img.src = url;
    setResult(null);
  }

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    setPreview(preprocessImage(v, v.videoWidth, v.videoHeight));
    stopCamera();
    setResult(null);
  }

  function onQuotaError(e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("QUOTA_EXCEEDED")) toast.error("Bạn đã dùng hết 15 lượt hỏi. Vui lòng liên hệ quản trị viên hoặc nâng cấp tài khoản.");
    else toast.error(msg || "Có lỗi xảy ra");
    qc.invalidateQueries({ queryKey: ["quota"] });
  }

  async function runAnalysis() {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await analyze({ data: { image: preview } });
      setResult(r.result);
      setChat([]);
    } catch (e) {
      onQuotaError(e);
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ["quota"] });
    }
  }

  async function sendQuestion(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    const next = [...chat, { role: "user" as const, content: q }];
    setChat(next);
    setQuestion("");
    setAsking(true);
    try {
      const ctx = result ? `${result.top.name} (${clampConfidence(result.top.confidence)}%), rủi ro ${RISK_INFO[result.risk].label}` : undefined;
      const r = await ask({ data: { messages: next, context: ctx } });
      setChat([...next, { role: "assistant", content: r.reply }]);
    } catch (err) {
      setChat(chat);
      setQuestion(q);
      onQuotaError(err);
    } finally {
      setAsking(false);
      qc.invalidateQueries({ queryKey: ["quota"] });
    }
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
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
          <Logo />
          <div className="flex items-center gap-3">
            <div className="hidden w-48 sm:block">
              <div className="mb-1 text-xs font-medium">Số lượt hỏi còn lại: <span className="text-primary">{left}/{max}</span></div>
              <Progress value={(left / max) * 100} className="h-1.5" />
            </div>
            <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Đăng xuất</span></Button>
          </div>
        </div>
        <div className="px-4 pb-2 text-xs font-medium sm:hidden">Số lượt hỏi còn lại: <span className="text-primary">{left}/{max}</span></div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1.05fr_1fr]">
        {exhausted && (
          <div className="flex items-start gap-3 rounded-2xl border border-destructive bg-destructive/10 p-4 text-sm text-destructive lg:col-span-2">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div><b>Bạn đã dùng hết 15/15 lượt hỏi.</b> Vui lòng liên hệ quản trị viên hoặc nâng cấp tài khoản để tiếp tục sử dụng.</div>
          </div>
        )}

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
                <img src={preview} alt="Ảnh đã chuẩn hóa" className="h-full w-full object-cover" />
                {busy && <div className="animate-scan absolute left-0 right-0 h-1 bg-gradient-primary shadow-elegant" />}
              </>
            ) : mode === "camera" ? (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
                <GuideFrame />
              </>
            ) : (
              <button type="button" onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
                className="flex h-full w-full flex-col items-center justify-center gap-3 border-2 border-dashed border-border text-muted-foreground transition hover:border-primary hover:text-primary">
                <Upload className="h-10 w-10" />
                <span className="font-medium">Nhấn hoặc kéo thả ảnh vào đây</span>
                <span className="text-xs">JPG, JPEG, PNG · vùng tổn thương nên nằm giữa ảnh</span>
              </button>
            )}
            <input ref={fileRef} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {mode === "camera" && !preview && <Button variant="hero" className="flex-1" onClick={capture}><Camera className="h-4 w-4" /> Chụp ảnh</Button>}
            {preview && (
              <>
                <Button variant="outline" onClick={() => { setPreview(null); setResult(null); }} disabled={busy}><RotateCcw className="h-4 w-4" /> Chọn lại</Button>
                <Button variant="hero" className="flex-1" onClick={runAnalysis} disabled={busy || exhausted}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Stethoscope className="h-4 w-4" />} Phân tích (dùng 1 lượt)
                </Button>
              </>
            )}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Mẹo: chụp gần, đủ sáng, không dùng đèn flash chói, giữ vùng da nằm trong khung để trích xuất vector d1 chính xác hơn.</p>
        </section>

        <section className="space-y-6">
          <div className="rounded-3xl border bg-card p-5 shadow-card">
            <h2 className="text-lg font-semibold">2. Kết quả sàng lọc</h2>
            {busy ? (
              <div className="flex flex-col items-center gap-3 py-14 text-center">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                <p className="font-medium">Đang trích xuất vector đặc trưng d1 và phân tích hình ảnh...</p>
                <p className="text-xs text-muted-foreground">Chuẩn hóa 512×512 → khử nhiễu → trích xuất d1 → lớp phân loại</p>
              </div>
            ) : result ? (
              <div className="mt-4 space-y-4">
                {!result.is_skin_image && (
                  <div className="flex gap-2 rounded-xl bg-warning/15 p-3 text-sm text-warning-foreground"><AlertTriangle className="h-4 w-4 shrink-0" /> {result.image_quality}</div>
                )}
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Nhóm bệnh dự đoán</div>
                  <div className="mt-1 flex items-end justify-between gap-3">
                    <h3 className="text-2xl font-bold">{result.top.name}</h3>
                    <span className="text-2xl font-bold text-primary">{clampConfidence(result.top.confidence)}%</span>
                  </div>
                  <Progress value={clampConfidence(result.top.confidence)} className="mt-2 h-2" />
                </div>
                <div className={`flex items-start gap-3 rounded-xl border-l-4 p-3 ${riskStyle[result.risk]}`}>
                  <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${riskDot[result.risk]}`} />
                  <div><div className="font-semibold">Mức cảnh báo: {RISK_INFO[result.risk].label}</div><div className="text-sm opacity-90">{RISK_INFO[result.risk].hint}</div></div>
                </div>
                {result.differentials.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Khả năng khác</div>
                    {result.differentials.map((d) => (
                      <div key={d.name} className="flex items-center gap-3 text-sm">
                        <span className="w-44 truncate">{d.name}</span>
                        <Progress value={clampConfidence(d.confidence)} className="h-1.5 flex-1" />
                        <span className="w-10 text-right text-muted-foreground">{clampConfidence(d.confidence)}%</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-sm">{result.description}</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><div className="mb-1 text-sm font-semibold">Triệu chứng thường gặp</div><ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{result.symptoms.map((s) => <li key={s}>{s}</li>)}</ul></div>
                  <div><div className="mb-1 text-sm font-semibold">Gợi ý tham khảo</div><ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{result.suggestions.map((s) => <li key={s}>{s}</li>)}</ul></div>
                </div>
              </div>
            ) : (
              <p className="py-14 text-center text-sm text-muted-foreground">Chưa có kết quả. Hãy tải hoặc chụp ảnh rồi bấm Phân tích.</p>
            )}
            <p className="mt-4 rounded-xl bg-secondary p-3 text-xs italic text-secondary-foreground">⚠️ {DISCLAIMER}</p>
          </div>

          <div className="rounded-3xl border bg-card p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Stethoscope className="h-5 w-5 text-primary" /> 3. Hỏi Bác sĩ AI</h2>
            <div className="mt-3 max-h-80 space-y-3 overflow-y-auto">
              {chat.length === 0 && <p className="text-sm text-muted-foreground">Ví dụ: “Tôi nên bôi gì?”, “Bệnh này có lây không?”. Mỗi câu hỏi dùng 1 lượt.</p>}
              {chat.map((m, i) => (
                <div key={i} className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "ml-8 bg-primary text-primary-foreground" : "mr-8 bg-muted"}`}>{m.content}</div>
              ))}
              {asking && <div className="mr-8 flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Bác sĩ AI đang trả lời...</div>}
            </div>
            <form onSubmit={sendQuestion} className="mt-3 flex gap-2">
              <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} maxLength={2000}
                placeholder={exhausted ? "Bạn đã hết lượt hỏi" : "Nhập câu hỏi của bạn..."} disabled={exhausted || asking} className="resize-none" />
              <Button type="submit" variant="hero" disabled={exhausted || asking || !question.trim()} className="h-auto"><Send className="h-4 w-4" /></Button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
