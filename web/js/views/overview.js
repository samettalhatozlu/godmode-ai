// Genel Bakış: projenin amacı, işleyişi ve gerçek kayıtlardan örneklerle kimin nasıl karar verdiği
import { api, cached, esc, card, kpi, pageHeader, sourceBadge, duration, tl, pct, num, icon } from '../core.js';
import { meetingLink, starAverage } from '../brief.js';
import { barList, donut, tipAttr } from '../charts.js';
import { impactWaterfall } from './risk.js';
import { startTour } from '../tour.js';

function firstOf(list) {
  return Array.isArray(list) && list.length ? list[0] : null;
}

export default async function overviewView(root, ctx) {
  const [o, bundle] = await Promise.all([cached('/api/v1/overview'), cached('/api/v1/analytics/decision-science')]);
  const [panel, interview] = await Promise.all([api('/api/v1/meetings/1'), api('/api/v1/meetings/2')]);
  if (!ctx.isCurrent()) return;

  const panelBrief = panel.brief?.brief || null;
  const ikBrief = interview.brief?.brief?.ik || null;
  const managerAction = firstOf(panelBrief?.yonetici_eylem_onerileri);
  const teamAction = firstOf(panelBrief?.ekip_eylemleri);
  const star = starAverage(interview.brief);
  const pending = '<span class="muted">Bu kayıt için karar raporu henüz üretilmedi; Toplantılar sayfasından üretebilirsiniz.</span>';

  root.innerHTML = `
  <section class="hero">
    <div class="hero-badges">
      <span class="badge badge-primary">Karar destek sistemi</span>
      <span class="badge badge-neutral">KVKK odaklı tasarım</span>
    </div>
    <h1>Toplantıdan karara: her önerisi kanıta bağlı yapay zeka karar desteği</h1>
    <p class="hero-lead">Toplantılar bittiğinde konuşulanlar çoğu zaman unutulur, alınan kararlar kişiden kişiye farklı yorumlanır.
      Bu sistem toplantı kaydını yazıya döker, kişisel verileri gizler ve <strong>yöneticiye</strong>, <strong>insan kaynaklarına</strong> ve
      <strong>ekip liderine</strong> ayrı birer karar raporu hazırlar. Raporlardaki her öneri, toplantıda söylenen cümleye bağlanır;
      öncelik ve risk gibi sayısal kararlar ise bilimsel karar modelleriyle desteklenir.</p>
  </section>

  <section class="start-strip" aria-label="Nereden başlamalı?">
    <div class="start-guide">
      <span class="start-guide-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2v20M6 5h10l3 3-3 3H6zM18 13H8l-3 3 3 3h10z"/></svg></span>
      <div><h2>Uygulamayı adım adım tanıyın</h2>
        <p>Rehber, toplantı kaydından karar raporuna uzanan akışı ve uygulamanın her sayfasını gerçek kayıtlar üzerinden bölüm bölüm gösterir; açılış kartından doğrudan bir bölüme de atlayabilirsiniz. İstediğiniz an sağ üstteki <strong>Rehber</strong> düğmesiyle yeniden açabilirsiniz.</p></div>
      <button class="btn btn-primary" id="overview-tour">Rehberi başlat ${icon('arrow')}</button>
    </div>
    <div class="start-links">
      <div class="start-links-title">Hızlı erişim</div>
      <a href="${meetingLink(1)}">${icon('meetings')}<span><strong>TÜYİD 2025 karar raporu</strong><small>Kanıtlı öneriler ve toplantı akışı</small></span></a>
      <a href="#/hr">${icon('hr')}<span><strong>Aday İsmail mülakat kararı</strong><small>STAR değerlendirmesi ve teklif</small></span></a>
      <a href="#/risk">${icon('risk')}<span><strong>Risk ve finansal etki</strong><small>10.000 senaryolu Monte Carlo</small></span></a>
      <button type="button" id="overview-pusula">${icon('compass')}<span><strong>Pusula'ya sorun</strong><small>Kaynak gösteren karar asistanı</small></span></button>
    </div>
  </section>

  <h2 class="mt-24" style="margin-bottom:12px">Nasıl çalışır?</h2>
  <div class="steps">
    <div class="step"><h3>Toplantı kaydedilir</h3><p>Ses veya video yüklenir ya da Google Meet ve Microsoft Teams'ten içe aktarılır.</p></div>
    <div class="step"><h3>Yazıya dökülür ve korunur</h3><p>Kayıt şirket bilgisayarında WhisperKit ya da bulutta Whisper ile yazıya dökülür; telefon, e-posta ve kimlik numarası gibi kişisel veriler gizlenir.</p></div>
    <div class="step"><h3>Yapay zeka analiz eder</h3><p>Yapay zeka konuşmayı inceler; karar modelleri öncelikleri, riskleri ve gecikme olasılığını hesaplar.</p></div>
    <div class="step"><h3>Herkes kendi raporunu alır</h3><p>Yönetici, İK ve ekip lideri, toplantıdaki kanıt cümleleriyle birlikte kendi karar raporunu görür.</p></div>
  </div>

  <h2 class="mt-24" style="margin-bottom:12px">Gerçek kayıtlardan örnekler</h2>
  <div class="grid grid-3" data-tour="overview-roles">
    <section class="card role-card">
      <div class="role-who">Yönetici için</div>
      <h3>TÜYİD Zirve 2025 Liderler Gözünden paneli sonrası</h3>
      <div class="role-example"><span>Önerilen karar</span>${managerAction ? esc(managerAction.eylem) : pending}</div>
      <a class="btn btn-sm" href="#/manager">Yönetici kararlarını gör ${icon('arrow')}</a>
    </section>
    <section class="card role-card">
      <div class="role-who">İnsan kaynakları için</div>
      <h3>.NET geliştirici adayı İsmail ile 59 dakikalık mülakat sonrası</h3>
      <div class="role-example"><span>İşe alım önerisi${star ? ` : STAR ortalaması ${num(star, 2)} / 5` : ''}</span>${ikBrief ? `<strong>${esc(ikBrief.oneri?.karar || '')}</strong> : ${esc(ikBrief.oneri?.gerekce || '')}` : pending}</div>
      <a class="btn btn-sm" href="#/hr">İK kararını gör ${icon('arrow')}</a>
    </section>
    <section class="card role-card">
      <div class="role-who">Ekip lideri için</div>
      <h3>Panelden ekiplere düşen işler</h3>
      <div class="role-example"><span>Ekibe aktarılacak iş</span>${teamAction ? esc(teamAction.eylem) : pending}</div>
      <a class="btn btn-sm" href="#/teamlead">Ekip görevlerini gör ${icon('arrow')}</a>
    </section>
  </div>

  <div class="row mt-24" style="justify-content:space-between;margin-bottom:12px"><h2>Sistemdeki gerçek toplantı kayıtları</h2>
    <span class="muted text-sm">${o.real_recording_count} kayıt : ${num(o.real_recording_minutes)} dakika : ${o.real_recording_segments.toLocaleString('tr-TR')} konuşma parçası</span></div>
  <div class="grid grid-4" data-tour="overview-recordings">
    ${o.real_recordings.map(m => `<a class="card recording-card" href="${meetingLink(m.id)}">
      <div class="row">${sourceBadge(m.source_type)}${m.is_interview ? '<span class="badge badge-primary">Mülakat</span>' : /TÜYİD/i.test(m.title) ? '<span class="badge badge-neutral">CEO paneli</span>' : '<span class="badge badge-neutral">Yüklenen kayıt</span>'}</div>
      <h3>${esc(m.title)}</h3>
      <p class="clamp-4">${esc(m.brief_summary || m.description || '')}</p>
      <div class="row"><span class="badge badge-neutral">${duration(m.duration_sec)}</span><span class="badge badge-neutral">${m.segment_count} parça</span></div>
      ${m.evidence_verified_pct != null ? `<div class="mini-meter" ${tipAttr([{ v: `%${num(m.evidence_verified_pct, 1)}`, l: 'kanıt alıntısı transkriptte doğrulandı', c: 'var(--st-good)' }], m.brief_model || '')}>
        <div class="mini-meter-head"><span>Doğrulanan kanıt</span><strong>%${num(m.evidence_verified_pct, 0)}</strong></div>
        <div class="bar-track"><div class="bar-fill ch-grow-x" style="width:${m.evidence_verified_pct}%;background:var(--st-good)"></div></div></div>` : ''}
    </a>`).join('')}
  </div>

  <h2 class="mt-24" style="margin-bottom:12px">Kararları destekleyen sayısal modeller</h2>
  <div class="grid grid-4">
    ${kpi({ label: 'Önerilen kararların net katkısı', value: tl(o.monte_carlo.net_contribution_tl), tone: 'success', sub: `Yatırım getirisi ${pct(o.monte_carlo.roi_pct)} : 10.000 senaryo ile hesaplandı` })}
    ${kpi({ label: 'Öncelikli yatırım kararı', value: esc(o.top_decision.code), tone: 'primary', sub: esc(o.top_decision.name) })}
    ${kpi({ label: 'Gecikme riski tahmin doğruluğu', value: pct(o.rf_metrics.cv_5fold_mean_pct, 2), sub: 'Random Forest, 5 katlı çapraz doğrulama' })}
    ${kpi({ label: 'Gecikme riski yüksek görev', value: `${o.risk_counts['Kritik Risk']}`, tone: 'danger', sub: `${tl(o.exposure_at_risk_tl)} finansal etki` })}
  </div>

  <div class="grid grid-3 mt-16" data-tour="overview-charts">
    ${card({ title: 'Kararların finansal etkisi', subtitle: 'Monte Carlo : 10.000 senaryo', body: impactWaterfall(bundle.monte_carlo, { width: 420, height: 240 }) })}
    ${card({ title: 'Öncelikli yatırımlar', subtitle: `AHP puanı : tutarlılık oranı ${num(bundle.ahp_topsis.consistency.cr, 4)}`, body: barList(
      [...bundle.ahp_topsis.comparative_ranking].sort((a, b) => a.ahp_rank - b.ahp_rank).map((r, i) => ({
        label: `${r.ahp_rank}. ${r.name}`, value: r.ahp_score_pct, color: i ? 'var(--chart-2)' : 'var(--chart-1)', tipLabel: `AHP puanı : TOPSIS C* ${num(r.topsis_c_star, 4)}` })),
      { format: v => `%${num(v, 1)}` }) })}
    ${card({ title: 'Görevlerin gecikme riski', subtitle: 'Random Forest tahmini', body: donut({
      parts: [['Kritik Risk', 'Kritik', 'var(--st-bad)'], ['Orta Risk', 'Orta', 'var(--st-warn)'], ['Düşük Risk', 'Düşük', 'var(--st-good)']]
        .map(([k, label, color]) => ({ label: `${label} risk`, value: o.risk_counts[k] || 0, color })),
      center: `${o.commitment_predictions}`, sub: 'görev', format: v => `${v} görev`, size: 150 }) })}
  </div>`;
  root.querySelector('#overview-tour').addEventListener('click', () => startTour());
  root.querySelector('#overview-pusula').addEventListener('click', () => document.getElementById('pusula-launcher')?.click());
}
