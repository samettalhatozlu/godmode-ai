# GodMode AI : bulut kurulumu (Hugging Face Spaces, Render, Google Cloud Run ve benzeri Docker ortamları)
# Gizli bilgiler imaja girmez; platformun "Secrets" / ortam değişkeni alanından verilir (bkz. README: Docker).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    TZ=Europe/Istanbul

# ffmpeg: yüklenen ses ve videoları bulutta yazıya dökmeden önce sıkıştırır; tzdata: tarih ve saatler Türkiye saatiyle
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg tzdata \
    && rm -rf /var/lib/apt/lists/*

# Hugging Face Spaces kapsayıcıyı 1000 numaralı kullanıcıyla çalıştırır; veri klasörü bu kullanıcıya yazılabilir olmalıdır
RUN useradd -m -u 1000 app
WORKDIR /home/app/godmode
COPY --chown=app:app . .
USER app

EXPOSE 7860
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/v1/health' % os.environ.get('PORT', '7860'), timeout=4)" || exit 1

CMD ["python", "-m", "godmode"]
