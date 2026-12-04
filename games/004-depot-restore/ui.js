function $(id) { return document.getElementById(id); }
export function formatTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
export class UI {
  constructor() {
    this.hud = $('hud'); this.title = $('titleScreen'); this.result = $('resultScreen');
    this.cellText = $('cellText'); this.timerText = $('timerText'); this.pips = [...document.querySelectorAll('#linePips .pip')];
    this.toastLane = $('toastLane'); this.loadingText = $('loadingText'); this.startPrompt = $('startPrompt');
    this.muteFlag = $('muteFlag');
  }
  setMuted(muted) {
    if (this.muteFlag) this.muteFlag.classList.toggle('hidden', !muted);
  }
  loading(done, total) {
    this.loadingText.textContent = done >= total ? '資材読込完了' : `資材読込中… ${done}/${total}`;
    if (done >= total) {
      this.loadingText.classList.add('hidden');
      this.startPrompt.classList.remove('hidden');
    }
  }
  showTitle() {
    this.title.classList.remove('hidden'); this.result.classList.add('hidden'); this.hud.classList.add('hidden');
  }
  showGame() {
    this.title.classList.add('hidden'); this.result.classList.add('hidden'); this.hud.classList.remove('hidden');
  }
  update(state) {
    this.cellText.textContent = `◆ 電源セル ${state.carried.length}/2`;
    this.timerText.textContent = `残り ${formatTime(state.timeLeft)}`;
    this.timerText.classList.toggle('low', state.timeLeft < 30);
    this.pips.forEach((p, i) => p.classList.toggle('done', !!state.terminals[i]?.restored));
  }
  toast(text, warn = false) {
    const div = document.createElement('div');
    div.className = `toast cut-panel${warn ? ' warn' : ''}`;
    div.textContent = text;
    this.toastLane.appendChild(div);
    setTimeout(() => div.remove(), 3200);
    while (this.toastLane.children.length > 4) this.toastLane.firstChild.remove();
  }
  eventToast(e) {
    if (e.type === 'pickup') this.toast(`電源セル取得 ${e.count}/2`);
    if (e.type === 'deliver') this.toast(`ライン${e.line + 1} セル搬入 ${e.delivered}/3`);
    if (e.type === 'line') this.toast(`ライン${e.line + 1} 復旧`);
    if (e.type === 'hit') this.toast(e.dropped ? '清掃機に接触：セルを落とした' : '清掃機に接触', true);
  }
  showResult(state) {
    this.hud.classList.add('hidden'); this.title.classList.add('hidden'); this.result.classList.remove('hidden');
    $('resultTitle').textContent = state.outcome === 'win' ? '全ライン復旧' : '時間切れ';
    $('resultScore').textContent = String(state.score).padStart(6, '0');
    $('resultLines').textContent = `${state.linesRestored}/3`;
    $('resultCells').textContent = String(state.stats.delivered);
    $('resultTime').textContent = formatTime(state.elapsed);
  }
}
