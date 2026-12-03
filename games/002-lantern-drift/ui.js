export class GameUI {
  constructor(onStart, onMute) {
    this.el = {
      title: document.getElementById('titleScreen'),
      result: document.getElementById('resultScreen'),
      hud: document.getElementById('hud'),
      start: document.getElementById('startButton'),
      retry: document.getElementById('retryButton'),
      mute: document.getElementById('muteButton'),
      time: document.getElementById('timeValue'),
      carry: document.getElementById('carryIcons'),
      score: document.getElementById('scoreValue'),
      finalScore: document.getElementById('finalScore'),
      bestScore: document.getElementById('bestScore')
    };
    this.el.start.addEventListener('click', onStart);
    this.el.retry.addEventListener('click', onStart);
    this.el.mute.addEventListener('click', () => {
      const muted = onMute();
      this.setMute(muted);
    });
  }

  setMute(muted) {
    this.el.mute.textContent = muted ? '音 ×' : '音 ○';
  }

  showTitle() {
    this.el.title.classList.remove('hidden');
    this.el.result.classList.add('hidden');
    this.el.hud.classList.add('hidden');
  }

  showGame() {
    this.el.title.classList.add('hidden');
    this.el.result.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  showResult(score, best) {
    this.el.title.classList.add('hidden');
    this.el.result.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.finalScore.textContent = String(score);
    this.el.bestScore.textContent = String(best);
  }

  update(state) {
    const t = Math.ceil(state.remaining);
    this.el.time.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    this.el.score.textContent = String(state.score);
    const n = state.boat.carrying.length;
    this.el.carry.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('span');
      s.className = 'lampIcon' + (i < n ? ' lit' : '');
      this.el.carry.appendChild(s);
    }
  }
}
