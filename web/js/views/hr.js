// İK Mülakat Kararı: gönüllü aday İsmail ile yapılan, kamuya açık deneme mülakatı kaydına dayalı işe alım kararı
import { api, cached, esc, card, table, pageHeader, pct, num, duration, sourceBadge, icon } from '../core.js';
import { briefMeta, hrSection, meetingLink, meetingFlow, starAverage, STAR_LABELS, collectEvidence } from '../brief.js';
import { barList, donut, gauge, radar, slope } from '../charts.js';

const INTERVIEW_MEETING_ID = 2;
const shortOption = name => (name.split(':').slice(1).join(':') || name).replace('(Önerilen Karar)', '').trim();

export default async function hrView(root, ctx) {
  const [bundle, detail, transcript] = await Promise.all([
    cached('/api/v1/analytics/decision-science'),
    api(`/api/v1/meetings/${INTERVIEW_MEETING_ID}`),
    cached(`/api/v1/meetings/${INTERVIEW_MEETING_ID}/transcript`),
  ]);
  if (!ctx.isCurrent()) return;
  const m = detail.meeting;
  const record = detail.brief;
  const ik = record?.brief?.ik;
  const model = bundle.ahp_topsis_hr;
  // Konuşma payı gerçek transkriptten hesaplanır (konuşmacı istatistikleri)
  const stats = detail.speaker_stats;
  const total = stats.reduce((a, s) => a + s.talk_time_sec, 0) || 1;
  const candidate = stats.find(s => /İsmail|Aday/i.test(s.speaker)) || stats[0];
  const candidateShare = candidate ? (candidate.talk_time_sec / total) * 100 : 0;
  const star = starAverage(record);
  const segmentCount = stats.reduce((a, s) => a + s.segments, 0);
  const evidence = collectEvidence(record);
  const verified = evidence.filter(e => e.dogrulandi !== false).length;
  const ranking = [...model.comparative_ranking].sort((a, b) => a.ahp_rank - b.ahp_rank);
  const optionColors = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

  root.innerHTML = pageHeader({
    eyebrow: 'Toplantı sonrası karar',
    title: 'İK Mülakat Kararı',
    description: 'Kıdemli .NET backend geliştirici pozisyonu için kurgulanan, gönüllü aday İsmail ile yapılmış 59 dakikalık deneme mülakatının kaydı (Tech Buddy YouTube kanalı). Sistem, adayın cevaplarını STAR yöntemine (Durum, Görev, Eylem, Sonuç) göre değerlendirir ve her puanı mülakattaki cümlelerle gösterir.',
    actions: `<a class="btn" href="${meetingLink(INTERVIEW_MEETING_ID)}">${icon('meetings')} Mülakat kaydını aç</a>`,
  }) + `
  <section class="card" data-tour="hr-candidate"><div class="card-body">
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:20px">
      <div class="row" style="gap:14px;align-items:center">
        <div class="brand-mark" style="width:52px;height:52px;font-size:18px" aria-hidden="true">İ</div>
        <div><h2 style="font-size:19px">${esc(ik?.aday || 'İsmail')}</h2>
          <p class="muted text-sm">${esc(ik?.pozisyon || 'Kıdemli Backend Geliştirici (.NET)')}</p>
          <div class="row mt-16">${sourceBadge(m.source_type)}<span class="badge badge-neutral">${duration(m.duration_sec)} ses kaydı</span><span class="badge badge-neutral">${segmentCount} konuşma parçası</span><span class="badge badge-success">Kişisel veriler gizlendi</span></div></div>
      </div>
      <div class="stat-inline">
        <div>Yapay zekanın önerisi<strong>${esc(ik?.oneri?.karar || '-')}</strong></div>
        <div>STAR ortalaması<strong>${star ? `${num(star, 2)} / 5` : '-'}</strong></div>
        <div>Karar modeli önerisi<strong style="font-size:14px;max-width:260px">${esc(shortOption(model.recommended_alternative.name))}</strong></div>
      </div>
    </div>
    ${briefMeta(record)}
  </div></section>

  <div class="mt-16" data-tour="hr-flow">${card({
    title: 'Mülakat akışı',
    subtitle: `Kim ne zaman konuştu ve değerlendirmedeki ${evidence.length} kanıt alıntısı mülakatın hangi anına ait? İşarete tıklayınca kaydın o anı açılır.`,
    body: meetingFlow({ meetingId: INTERVIEW_MEETING_ID, duration: m.duration_sec, segments: transcript.segments, record }),
  })}</div>

  <div class="grid grid-3 mt-16" data-tour="hr-star">
    ${card({
      title: 'STAR profili',
      subtitle: 'Her boyut 5 üzerinden; puanların kanıtı aşağıdaki değerlendirmede',
      body: ik ? radar({ axes: Object.entries(STAR_LABELS).map(([k, label]) => ({ label, value: Number(ik.star?.[k]?.puan) || 0, note: (ik.star?.[k]?.degerlendirme || '').slice(0, 120) })), max: 5, size: 280 })
        : '<p class="muted">Rapor bekleniyor.</p>',
    })}
    ${card({
      title: 'Konuşma dengesi',
      subtitle: 'Gerçek transkriptten, kural tabanlı konuşmacı etiketleriyle (yaklaşık); iyi bir mülakatta adayın payı %70 civarında olmalı (çizgi)',
      body: `${gauge({ value: candidateShare, label: 'Adayın konuşma payı', target: 70, tone: candidateShare >= 60 && candidateShare <= 80 ? 'success' : 'warning' })}
        <div class="mt-16">${donut({ parts: stats.map((s, i) => ({ label: s.speaker, value: s.talk_time_sec, color: i ? 'var(--chart-2)' : 'var(--chart-1)' })), size: 120, thickness: 16, center: duration(total), sub: 'konuşma', format: v => duration(v) })}</div>`,
    })}
    ${card({
      title: 'Kanıt doğrulama',
      subtitle: 'Yapay zekanın alıntıları transkriptte bulundu mu?',
      body: `${gauge({ value: evidence.length ? verified / evidence.length * 100 : 0, label: `${verified} / ${evidence.length} alıntı doğrulandı`, tone: 'primary' })}
        <div class="divider"></div>
        <h3 class="section-title">Teklif kararında kriterlerin ağırlığı</h3>
        ${barList(model.criteria.map(c => ({ label: c.name, value: c.ahp_weight_pct })), { format: v => pct(v, 1) })}
        <p class="chart-caption">AHP tutarlılık oranı ${num(model.consistency.cr, 4)} (0,10'un altında, tutarlı).</p>`,
    })}
  </div>

  <div class="mt-16">${record ? card({ title: 'Yapay zekanın mülakat değerlendirmesi', subtitle: 'Her puanın altında, puanı destekleyen aday cümlesi yer alır; cümleye tıklayınca kaydın o anı açılır.', body: hrSection(record, INTERVIEW_MEETING_ID) })
    : `<section class="card"><div class="card-body"><div class="empty">Mülakat raporu henüz üretilmedi. <a href="${meetingLink(INTERVIEW_MEETING_ID)}">Mülakat sayfasından üretin</a>.</div></div></section>`}</div>

  <div class="mt-16" data-tour="hr-offer">${card({
    title: 'Hangi teklif yapılmalı?',
    subtitle: `Dört teklif seçeneği AHP ve TOPSIS yöntemleriyle ayrı ayrı sıralandı; iki yöntemin uyumu (Spearman) ${num(model.spearman_rank_correlation, 2)}.`,
    body: `${slope({
      leftTitle: 'AHP sırası', rightTitle: 'TOPSIS sırası', width: 1000, side: 300,
      items: ranking.map((r, i) => ({
        label: shortOption(r.name), short: shortOption(r.name).replace(/ (Paketi|Teklifi)$/, '').slice(0, 34),
        left: r.ahp_rank, right: r.topsis_rank, leftText: `AHP puanı %${num(r.ahp_score_pct, 2)}`, rightText: `C* = ${num(r.topsis_c_star, 4)}`, color: optionColors[i],
      })),
    })}${table({
      columns: [
        { label: 'Sıra', render: r => `<span class="badge ${r.ahp_rank === 1 ? 'badge-primary' : 'badge-neutral'}">${r.ahp_rank}</span>` },
        { label: 'Teklif seçeneği', render: r => `<div class="cell-title">${esc(shortOption(r.name))}</div><div class="muted">${esc(r.explainability)}</div>` },
        { label: 'AHP puanı', num: true, render: r => pct(r.ahp_score_pct, 2) },
        { label: 'TOPSIS yakınlık', num: true, render: r => num(r.topsis_c_star, 4) },
      ],
      rows: ranking,
    })}`,
    footer: 'Kriter puanları İK uzmanının mülakat değerlendirmesine dayanır; model bu değerlendirmeyi ağırlıklandırarak tutarlı ve açıklanabilir bir sıralamaya dönüştürür. Yapay zekanın önerisi mülakat cümlelerine, karar modelinin önerisi ağırlıklı kriterlere dayanır; son kararı İK verir.',
  })}</div>`;
}
