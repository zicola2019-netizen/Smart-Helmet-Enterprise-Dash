"use client";
import { useState, useEffect } from "react";
import { db } from "./firebase";
import { ref, onValue } from "firebase/database";
import {
  HardHat, Thermometer, Droplet, Wind, Heart, Activity, Ruler, Sun, Volume,
  ShieldAlert, MapPin, Sparkles, AlertTriangle, CheckCircle, MessageCircle,
} from "@/components/icons";
import TrendChart from "@/components/TrendChart";

export default function Home() {
  const [data, setData] = useState({
    temperature: 0, humidity: 0, gas: 0, heart_rate: 0, spo2: 0,
    distance: 0, light: 0, noise: 0, fall: false, worn: false,
    danger: false, reasons: "Connecting to Firebase...",
  });

  const [report, setReport] = useState<{
    score: number;
    findings: { text: string; level: "danger" | "warn" | "ok" }[];
    recs: string[];
  } | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);

  useEffect(() => {
    const dbRef = ref(db, "helmet_data");
    const unsubscribe = onValue(dbRef, (snapshot) => {
      const val = snapshot.val();
      if (val) {
        setData(val);
        setUpdated(new Date());
      }
    });
    return () => unsubscribe();
  }, []);

  // Rule-based safety score, computed in the browser from the live readings.
  const handleAIAnalysis = () => {
    let score = 100;
    const findings: { text: string; level: "danger" | "warn" | "ok" }[] = [];
    const recs: string[] = [];

    if (data.gas > 300) {
      score -= 30;
      findings.push({ text: "تسريب غاز خطير", level: "danger" });
      recs.push("إخلاء المنطقة فوراً وتشغيل التهوية.");
    } else {
      findings.push({ text: "مستوى الغاز في النطاق الآمن", level: "ok" });
    }

    if (data.temperature > 40) {
      score -= 20;
      findings.push({ text: "إجهاد حراري شديد", level: "danger" });
      recs.push("أخذ استراحة وشرب مياه.");
    } else {
      findings.push({ text: "درجة الحرارة طبيعية", level: "ok" });
    }

    if (data.spo2 > 0 && data.spo2 <= 90) {
      score -= 25;
      findings.push({ text: "أكسجين الدم منخفض بشكل خطير", level: "danger" });
      recs.push("الجلوس في مكان جيد التهوية واستدعاء المساعدة الطبية فوراً.");
    } else if (data.spo2 > 90 && data.spo2 <= 94) {
      score -= 10;
      findings.push({ text: "أكسجين الدم أقل من الطبيعي", level: "warn" });
      recs.push("أخذ استراحة ومراقبة التنفس، وطلب المساعدة لو استمر الانخفاض.");
    } else {
      findings.push({ text: "أكسجين الدم طبيعي", level: "ok" });
    }

    if (data.distance < 100 && data.distance > 0) {
      score -= 15;
      findings.push({ text: "خطر اصطدام قريب", level: "danger" });
      recs.push("الابتعاد عن المعدات فوراً.");
    } else {
      findings.push({ text: "مسافة آمنة من العوائق", level: "ok" });
    }

    if (!data.worn) {
      score -= 10;
      findings.push({ text: "الخوذة غير مرتدية", level: "warn" });
      recs.push("ارتداء الخوذة فوراً.");
    } else {
      findings.push({ text: "الخوذة مرتدية", level: "ok" });
    }

    if (score < 0) score = 0;
    if (recs.length === 0) recs.push("الاستمرار في العمل بأمان.");

    setReport({ score, findings, recs });
  };

  // SpO2 bands: 95+ normal, 91-94 warning, 90 and below danger
  const spo2 = Number(data.spo2) || 0;
  const spo2Band = spo2 >= 95 ? "NORMAL" : spo2 >= 91 ? "WARNING" : "DANGER";
  const spo2Color = spo2 >= 95 ? "text-emerald-400" : spo2 >= 91 ? "text-amber-400" : "text-rose-400";
  const scoreLabel = report ? (report.score >= 90 ? "آمن" : report.score >= 70 ? "تحذير" : "خطر") : "";
  const scoreColor = report
    ? report.score >= 90
      ? "text-emerald-400"
      : report.score >= 70
      ? "text-amber-400"
      : "text-rose-400"
    : "";
  const scoreBox = report
    ? report.score >= 90
      ? "border-emerald-900/60 bg-emerald-950/20"
      : report.score >= 70
      ? "border-amber-900/60 bg-amber-950/20"
      : "border-rose-900/60 bg-rose-950/20"
    : "";

  const phoneNumber = "201283605279";
  const locationLink = "https://maps.google.com/?q=30.0444,31.2357";
  const whatsappMessage = encodeURIComponent(
    `🚨 EMERGENCY ALERT! 🚨\nHelmet Status: DANGER\nReason: ${data.reasons}\nLocation: ${locationLink}`
  );
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${whatsappMessage}`;

  const card = "rounded-xl border border-slate-800 bg-slate-900/60 p-4";
  const label = "flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2";
  const value = "text-2xl font-semibold text-slate-100 leading-none";
  const unit = "text-xs font-normal text-slate-500 ml-1";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 px-6 py-8 font-sans">
      <header className="mx-auto max-w-6xl mb-6 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900">
              <HardHat className="h-6 w-6 text-teal-400" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Smart Helmet</p>
              <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-slate-100">Worker Safety Platform</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-400">
              <span className={`h-1.5 w-1.5 rounded-full ${data.danger ? "bg-rose-400" : "bg-emerald-400"}`} />
              {data.danger ? "Alert" : "Live"} · Firebase
              {updated ? ` · ${updated.toLocaleTimeString()}` : ""}
            </span>
            <a href="/safety3d" className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100">
              Open 3D Worker View
            </a>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto mb-6">
        {data.danger ? (
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 rounded-xl border border-rose-900/70 bg-rose-950/40 p-4">
            <div className="flex items-center gap-2.5 text-rose-300 text-base md:text-lg font-medium text-center md:text-left">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
              <span>CRITICAL WARNING: {data.reasons}</span>
            </div>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500">
              <MessageCircle className="h-4 w-4" />
              Send WhatsApp SOS
            </a>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2.5 rounded-xl border border-emerald-900/70 bg-emerald-950/30 p-4 text-base md:text-lg font-medium text-emerald-300">
            <CheckCircle className="h-5 w-5 text-emerald-400" />
            SYSTEM NORMAL: ALL PARAMETERS STABLE
          </div>
        )}
      </div>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 grid grid-cols-2 md:grid-cols-3 gap-4">
          <div className={card}>
            <p className={label}><Thermometer className="h-3.5 w-3.5" /> Temperature</p>
            <p className={value}>{data.temperature}<span className={unit}>°C</span></p>
          </div>
          <div className={card}>
            <p className={label}><Droplet className="h-3.5 w-3.5" /> Humidity</p>
            <p className={value}>{data.humidity}<span className={unit}>%</span></p>
          </div>
          <div className={card}>
            <p className={label}><Wind className="h-3.5 w-3.5" /> Gas</p>
            <p className={value}>{data.gas}<span className={unit}>ppm</span></p>
          </div>
          <div className={card}>
            <p className={label}><Heart className="h-3.5 w-3.5" /> Heart Rate</p>
            <p className={value}>{data.heart_rate}<span className={unit}>bpm</span></p>
          </div>
          <div className={`${card} ${spo2 > 0 && spo2 <= 90 ? "border-rose-900/70 bg-rose-950/20" : spo2 > 90 && spo2 <= 94 ? "border-amber-900/60 bg-amber-950/10" : ""}`}>
            <p className={label}><Activity className="h-3.5 w-3.5" /> Blood Oxygen (SpO2)</p>
            <p className={value}>{data.spo2}<span className={unit}>%</span></p>
            <p className={`mt-1.5 text-[11px] font-semibold tracking-wide ${spo2 > 0 ? spo2Color : "text-slate-600"}`}>
              {spo2 > 0 ? spo2Band : "NO DATA"}
            </p>
          </div>
          <div className={card}>
            <p className={label}><Ruler className="h-3.5 w-3.5" /> Distance</p>
            <p className={value}>{data.distance}<span className={unit}>cm</span></p>
          </div>
          <div className={card}>
            <p className={label}><Sun className="h-3.5 w-3.5" /> Light Level</p>
            <p className={value}>{data.light}<span className={unit}>lux</span></p>
          </div>
          <div className={card}>
            <p className={label}><Volume className="h-3.5 w-3.5" /> Noise Level</p>
            <p className={value}>{data.noise}<span className={unit}>dB</span></p>
          </div>
          <div className={`${card} flex flex-col justify-between`}>
            <div>
              <p className={label}><ShieldAlert className="h-3.5 w-3.5" /> Fall Status</p>
              <p className={`text-base font-semibold ${data.fall ? "text-rose-400" : "text-emerald-400"}`}>{data.fall ? "DETECTED" : "SECURE"}</p>
            </div>
            <div className="mt-3">
              <p className={label}><HardHat className="h-3.5 w-3.5" /> Helmet Worn</p>
              <p className={`text-base font-semibold ${data.worn ? "text-emerald-400" : "text-rose-400"}`}>{data.worn ? "YES" : "NO"}</p>
            </div>
          </div>
        </div>

        <div className={`${card} flex flex-col`}>
          <p className={`${label} mb-3`}><MapPin className="h-3.5 w-3.5" /> Live Location Tracker</p>
          <div className="flex-grow overflow-hidden rounded-lg border border-slate-800 min-h-[300px]">
            <iframe width="100%" height="100%" style={{ border: 0, minHeight: "400px" }} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=30.0444,31.2357&t=&z=13&ie=UTF8&iwloc=&output=embed"></iframe>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto mt-6">
        <TrendChart
          spo2={Number(data.spo2) || 0}
          heart={Number(data.heart_rate) || 0}
          gas={Number(data.gas) || 0}
          temp={Number(data.temperature) || 0}
        />
      </div>

      <div className="max-w-6xl mx-auto mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300">
            <Sparkles className="h-4 w-4 text-teal-400" />
            AI Diagnostics &amp; Safety Report
          </h2>
          <span className="rounded-md border border-slate-800 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Rule-based · live readings
          </span>
        </div>
        <button
          onClick={handleAIAnalysis}
          className="mb-4 w-full rounded-lg bg-teal-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-500 md:w-auto"
        >
          {report ? "إعادة تشغيل التحليل" : "تشغيل تحليل السلامة"}
        </button>
        {report && (
          <div className="grid gap-6 md:grid-cols-[150px_1fr]">
            <div className={`flex flex-col items-center justify-center rounded-xl border p-4 ${scoreBox}`}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Safety score</p>
              <p className={`mt-1 text-4xl font-semibold leading-none ${scoreColor}`}>{report.score}</p>
              <p className={`mt-1.5 text-[11px] font-semibold ${scoreColor}`}>{scoreLabel}</p>
            </div>
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Findings</p>
                <ul className="space-y-1.5">
                  {report.findings.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      {f.level === "ok" ? (
                        <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertTriangle
                          className={`mt-0.5 h-4 w-4 shrink-0 ${f.level === "danger" ? "text-rose-400" : "text-amber-400"}`}
                        />
                      )}
                      <span className={f.level === "ok" ? "text-slate-400" : "text-slate-200"}>{f.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">التوصيات الفورية</p>
                <ol className="space-y-1.5">
                  {report.recs.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[9px] font-semibold text-slate-400">
                        {i + 1}
                      </span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
