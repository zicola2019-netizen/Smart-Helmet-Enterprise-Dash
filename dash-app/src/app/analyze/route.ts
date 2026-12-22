import { NextResponse } from 'next/server';
import { evaluate, reasonText, THRESHOLDS, type HelmetData } from '@/lib/rules';

// Same rule engine as the dashboard: one place decides what is normal, warning or danger.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const data: HelmetData = {
      temperature: 0, humidity: 0, gas: 0, heart_rate: 0, spo2: 0,
      distance: 0, light: 0, noise: 0, fall: false, worn: true,
      ...body,
    };

    const ev = evaluate(data);

    return NextResponse.json({
      score: ev.score,
      level: ev.level,
      reason: reasonText(ev),
      findings: ev.results.map((r) => ({
        channel: r.channel.key,
        label: r.channel.label,
        value: r.value,
        unit: r.channel.unit,
        band: r.band,
        message: r.message,
        messageAr: r.messageAr,
        recommendationAr: r.band === 'ok' ? null : r.channel.recommendationAr(r.value ?? 0),
      })),
      thresholds: THRESHOLDS,
    });
  } catch {
    return NextResponse.json({ error: 'حدث خطأ في التحليل' }, { status: 500 });
  }
}
