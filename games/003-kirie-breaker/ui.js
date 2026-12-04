const SETTINGS_KEY = 'kirieBreaker.juice.v1';
const BEST_KEY = 'kirieBreaker.best.v1';
const MUTE_KEY = 'kirieBreaker.muted.v1';

export const DEFAULT_JUICE_SETTINGS = Object.freeze({
  hitStop: true,
  shake: true,
  flash: true,
  spring: true,
  particles: true,
  sfx: true,
  floatText: true,
  intensity: 0.9
});

function $(id) {
  return document.getElementById(id);
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

export function loadBestScore() {
  const n = Number(localStorage.getItem(BEST_KEY) || 0);
  return Number.isFinite(n) ? n : 0;
}

export function saveBestScore(score) {
  localStorage.setItem(BEST_KEY, String(Math.max(0, Math.floor(score))));
}

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'),
      score: $('scoreValue'),
      combo: $('comboValue'),
      lives: $('livesValue'),
      stage: $('stageValue'),
      title: $('titleScreen'),
      result: $('resultScreen'),
      start: $('startButton'),
      retry: $('retryButton'),
      titleButton: $('titleButton'),
      titleBest: $('titleBest'),
      finalScore: $('finalScore'),
      bestScore: $('bestScore'),
      litWindows: $('litWindows'),
      maxCombo: $('maxCombo'),
      recordSeal: $('recordSeal'),
      stageMessage: $('stageMessage'),
      juicePanel: $('juicePanel'),
      juiceButton: $('juiceButton'),
      muteButton: $('muteButton'),
      intensity: $('intensitySlider'),
      intensityValue: $('intensityValue'),
      allOff: $('allOffButton'),
      resetJuice: $('resetJuiceButton')
    };
    this.settings = loadJSON(SETTINGS_KEY, DEFAULT_JUICE_SETTINGS);
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    this.onJuiceChange = null;
    this.onMuteChange = null;
    this.messageTimer = 0;
    this.bindPanel();
    this.syncPanel();
    this.syncMute();
  }

  bindPanel() {
    for (const input of this.el.juicePanel.querySelectorAll('input[data-juice]')) {
      input.addEventListener('change', () => {
        this.settings[input.dataset.juice] = input.checked;
        this.saveSettings();
      });
    }
    this.el.intensity.addEventListener('input', () => {
      this.settings.intensity = Number(this.el.intensity.value);
      this.saveSettings();
    });
    this.el.allOff.addEventListener('click', () => {
      for (const key of Object.keys(DEFAULT_JUICE_SETTINGS)) {
        if (key !== 'intensity') this.settings[key] = false;
      }
      this.saveSettings();
      this.syncPanel();
    });
    this.el.resetJuice.addEventListener('click', () => {
      this.settings = { ...DEFAULT_JUICE_SETTINGS };
      this.saveSettings();
      this.syncPanel();
    });
    this.el.juiceButton.addEventListener('click', () => this.toggleJuicePanel());
    this.el.muteButton.addEventListener('click', () => {
      this.muted = !this.muted;
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      this.syncMute();
      this.onMuteChange?.(this.muted);
    });
  }

  bindActions({ start, retry, title }) {
    this.el.start.addEventListener('click', start);
    this.el.retry.addEventListener('click', retry);
    this.el.titleButton.addEventListener('click', title);
  }

  saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this.syncPanel();
    this.onJuiceChange?.({ ...this.settings });
  }

  syncPanel() {
    for (const input of this.el.juicePanel.querySelectorAll('input[data-juice]')) {
      input.checked = Boolean(this.settings[input.dataset.juice]);
    }
    this.el.intensity.value = String(this.settings.intensity);
    this.el.intensityValue.textContent = `${Math.round(this.settings.intensity * 100)}%`;
  }

  syncMute() {
    this.el.muteButton.textContent = this.muted ? '音 切' : '音 入';
  }

  toggleJuicePanel(force) {
    const show = force ?? this.el.juicePanel.classList.contains('hidden');
    this.el.juicePanel.classList.toggle('hidden', !show);
  }

  showTitle(best) {
    this.el.titleBest.textContent = String(best);
    this.el.title.classList.remove('hidden');
    this.el.result.classList.add('hidden');
    this.el.hud.classList.add('hidden');
  }

  showGame() {
    this.el.title.classList.add('hidden');
    this.el.result.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  showResult(stats, best, isRecord) {
    this.el.title.classList.add('hidden');
    this.el.result.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.finalScore.textContent = String(stats.score);
    this.el.bestScore.textContent = String(best);
    this.el.litWindows.textContent = `${stats.litWindows} 窓`;
    this.el.maxCombo.textContent = String(stats.maxCombo);
    this.el.recordSeal.classList.toggle('hidden', !isRecord);
  }

  updateHUD(state, bonusLit = 0) {
    if (!state) return;
    this.el.score.textContent = String(state.score);
    this.el.combo.textContent = String(state.combo);
    this.el.lives.textContent = String(Math.max(0, state.lives));
    this.el.stage.textContent = `${state.stage} / 3`;
    if (bonusLit) this.el.litWindows.textContent = String(bonusLit + state.litWindows);
  }

  stageMessage(text) {
    window.clearTimeout(this.messageTimer);
    this.el.stageMessage.textContent = text;
    this.el.stageMessage.classList.remove('hidden');
    this.el.stageMessage.style.animation = 'none';
    void this.el.stageMessage.offsetWidth;
    this.el.stageMessage.style.animation = '';
    this.messageTimer = window.setTimeout(() => this.el.stageMessage.classList.add('hidden'), 1750);
  }
}
