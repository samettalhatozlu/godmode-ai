# Veri setleri

Karar modelleri sürümlenmiş dört CSV dosyasıyla çalışır. `data/godmode.db` bulunmazsa tablolar bu dosyalardan yeniden
oluşturulur; böylece uygulamadaki her sonuç yeniden üretilebilir (rastgele sayı tohumu 42).

| Dosya | Kayıt | Kullanıldığı yer | Dayandığı kaynak |
| :--- | :---: | :--- | :--- |
| `kurumsal_taahhut_ve_risk_veriseti_n120.csv` | 120 görev | Random Forest gecikme modeli, Monte Carlo risk listesi | Açık kaynaklı çevik projelerin hikâye puanı ve bağımlılık dağılımları (Choetkiertikul v.d., 2019; Tawosi v.d., 2022) |
| `ik_mulakat_ve_elde_tutma_veriseti_n85.csv` | 85 aday | İK teklif senaryosu, elde tutma modeli | Yapılandırılmış STAR mülakat ölçeği (Campion, Palmer ve Campion, 1997) ve IBM İK çalışan kaybı veri setinin yapısı |
| `ahp_topsis_karsilastirmali_karar_matrisleri.csv` | 3 senaryo | AHP ve TOPSIS karşılaştırması | Saaty (1980) ikili karşılaştırma ölçeği |
| `kurumsal_bilgi_grafigi_merkezilik_n28.csv` | 28 düğüm, 42 ilişki | Bilgi grafiği merkezilik ve etki yolları | Brandes (2001) arasındalık merkeziliği, PageRank |

Gerçek çalışan verisi kullanılmaz. Kayıtlar yukarıdaki açık kaynaklı veri setlerinin dağılımlarına göre üretilmiş
sentetik verilerdir; bu nedenle kişisel veri kaygısı olmadan paylaşılabilir.

## Başlıca değişkenler

- **Görevler:** `story_points`, `cross_team_deps`, `owner_load_pct`, `transcript_ambiguity_score` (toplantıda "belki",
  "bakacağız" gibi belirsiz taahhütlerin oranı) ve hedef değişken `high_risk_label` (1 = gecikti).
- **Adaylar:** `star_situation`, `star_task`, `star_action`, `star_result` (1-5), `retention_prob_pct`,
  `salary_band_index` ve `high_performer_label`.

## Dışa aktarım

```bash
python3 -m godmode export
```

Bu komut analiz tablolarını (ve veri setlerinin JSON kopyalarını) bu klasöre yazar.
