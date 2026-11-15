'use strict';
// 리소스 허브 합치기 렌더러: 추가 설치 없이 Chromium의 canvas·OfflineAudioContext·MediaRecorder로 그린다.
// 배치·시간표는 main(src/core/resource-hub/compose.js)이 검증해 넘기고, 여기서는 그 계획대로 픽셀·소리·영상만 만든다.
window.resourceHubRender = (() => {
  const loadImage = (url) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(Error('이미지를 읽지 못했습니다.')); img.src = url; });
  const blobToBase64 = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
  const dataToArrayBuffer = (url) => { const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out.buffer; };

  /** PCM 16비트 WAV. channels: Float32Array 배열(같은 길이). */
  function encodeWav(channels, sampleRate) {
    const count = channels.length, frames = channels[0].length, bytes = frames * count * 2;
    const view = new DataView(new ArrayBuffer(44 + bytes));
    const text = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVE'); text(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, count, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * count * 2, true); view.setUint16(32, count * 2, true); view.setUint16(34, 16, true);
    text(36, 'data'); view.setUint32(40, bytes, true);
    let o = 44;
    for (let i = 0; i < frames; i++) for (let c = 0; c < count; c++) { const s = Math.max(-1, Math.min(1, channels[c][i])); view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Uint8Array(view.buffer);
  }

  async function decode(url) {
    const ctx = new OfflineAudioContext(2, 1, 48000);
    return ctx.decodeAudioData(dataToArrayBuffer(url));
  }

  /** 계획(compose.spriteSheet)대로 PNG를 만든다. urls: 자산 ID → data URL */
  async function spriteSheet(plan, urls) {
    const canvas = document.createElement('canvas'); canvas.width = plan.width; canvas.height = plan.height;
    const g = canvas.getContext('2d');
    for (const c of plan.cells) g.drawImage(await loadImage(urls[c.asset]), c.drawX, c.drawY);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  /** 계획(compose.audioMix)대로 스테레오 WAV를 만든다. buffers: 자산 ID → AudioBuffer */
  async function audioMix(plan, buffers) {
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(plan.duration * plan.sampleRate)), plan.sampleRate);
    for (const t of plan.tracks) {
      if (t.mute) continue;
      const bus = ctx.createGain(); bus.gain.value = t.gain; bus.connect(ctx.destination);
      for (const c of t.clips) {
        const src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = buffers[c.asset]; src.connect(g); g.connect(bus);
        g.gain.setValueAtTime(c.fadeIn ? 0 : c.gain, c.start);
        if (c.fadeIn) g.gain.linearRampToValueAtTime(c.gain, c.start + c.fadeIn);
        if (c.fadeOut) { g.gain.setValueAtTime(c.gain, c.start + c.duration - c.fadeOut); g.gain.linearRampToValueAtTime(0, c.start + c.duration); }
        src.start(c.start, c.offset, c.duration);
      }
    }
    const out = await ctx.startRendering();
    return new Blob([encodeWav([out.getChannelData(0), out.getChannelData(1)], out.sampleRate)], { type: 'audio/wav' });
  }

  /** 계획(compose.imageVoiceVideo)대로 WebM을 실시간으로 녹화한다. 영상 길이만큼 걸린다. */
  async function imageVoiceVideo(plan, urls, buffers, onProgress = () => {}) {
    const canvas = document.createElement('canvas'); canvas.width = plan.width; canvas.height = plan.height;
    const g = canvas.getContext('2d'), images = {};
    for (const s of plan.scenes) images[s.image] ||= await loadImage(urls[s.image]);
    const audio = new AudioContext(), dest = audio.createMediaStreamDestination();
    const stream = new MediaStream([...canvas.captureStream(plan.fps).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 }), chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((resolve) => { rec.onstop = resolve; });
    const t0 = audio.currentTime + 0.2;
    for (const s of plan.scenes) if (s.voice) { const src = audio.createBufferSource(); src.buffer = buffers[s.voice.asset]; src.connect(dest); src.start(t0 + s.start); }
    rec.start(250);
    await new Promise((resolve) => {
      const frame = () => {
        const t = audio.currentTime - t0;
        if (t >= plan.duration) return resolve();
        const s = plan.scenes.find((x) => t >= x.start && t < x.start + x.duration) || plan.scenes[0], img = images[s.image];
        const p = Math.max(0, Math.min(1, (t - s.start) / s.duration)), base = Math.max(plan.width / img.width, plan.height / img.height);
        const zoom = s.motion === 'zoom-in' ? 1 + 0.12 * p : (s.motion === 'pan-left' || s.motion === 'pan-right') ? 1.12 : 1;
        const w = img.width * base * zoom, h = img.height * base * zoom;
        const shift = s.motion === 'pan-left' ? (w - plan.width) * (0.5 - p) : s.motion === 'pan-right' ? (w - plan.width) * (p - 0.5) : 0;
        g.fillStyle = '#000'; g.fillRect(0, 0, plan.width, plan.height);
        g.drawImage(img, (plan.width - w) / 2 + shift, (plan.height - h) / 2, w, h);
        if (s.caption) { g.font = `${Math.round(plan.height / 22)}px sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, plan.height * 0.84, plan.width, plan.height * 0.12); g.fillStyle = '#fff'; g.fillText(s.caption, plan.width / 2, plan.height * 0.91); }
        onProgress(t / plan.duration);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    rec.stop(); await done; await audio.close();
    return new Blob(chunks, { type: 'video/webm' });
  }

  return { loadImage, blobToBase64, encodeWav, decode, spriteSheet, audioMix, imageVoiceVideo };
})();
