(() => {
  'use strict';

  const months = ['Июнь', 'Июль', 'Август'];
  const warm = [92, 127, 176];
  const hot = [9, 14, 18];
  const funnel = {
    warm: [64, 18, 7],
    hot: [82, 61, 43]
  };

  const byId = (id) => document.getElementById(id);
  const monthCaption = byId('month-caption');
  const warmKpi = byId('warm-kpi');
  const hotKpi = byId('hot-kpi');

  function selectMonth(index) {
    if (!Number.isInteger(index) || index < 0 || index > 2) return;
    if (warmKpi) warmKpi.textContent = String(warm[index]);
    if (hotKpi) hotKpi.textContent = String(hot[index]);
    if (monthCaption) monthCaption.textContent = `${months[index]} · в среднем за день`;
    document.querySelectorAll('[data-month]').forEach((button) => {
      const selected = Number(button.dataset.month) === index;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    });
  }

  document.querySelectorAll('[data-month]').forEach((button) => {
    button.addEventListener('click', () => selectMonth(Number(button.dataset.month)));
  });
  selectMonth(2);

  function selectFunnel(kind) {
    const values = funnel[kind];
    if (!values) return;
    document.querySelectorAll('[data-funnel]').forEach((button) => {
      const selected = button.dataset.funnel === kind;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    });
    values.forEach((value, index) => {
      const valueNode = document.querySelector(`[data-stage-value="${index}"]`);
      const barNode = document.querySelector(`[data-stage-bar="${index}"]`);
      if (valueNode) valueNode.textContent = String(value);
      if (barNode) {
        barNode.style.width = `${value}%`;

      }
    });
  }

  document.querySelectorAll('[data-funnel]').forEach((button) => {
    button.addEventListener('click', () => selectFunnel(button.dataset.funnel));
  });
  selectFunnel('warm');

  const managers = byId('managers');
  function updateCapacity() {
    if (!managers) return;
    const count = Number(managers.value);
    const managerCount = byId('manager-count');
    const load = byId('load');
    const status = byId('status');
    const capacity = byId('capacity');
    if (managerCount) managerCount.textContent = String(count);
    if (load) load.textContent = (48 / count).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
    const dailyCapacity = count * 7;
    status.textContent = dailyCapacity < 48 ? 'Дефицит' : count === Math.ceil(48 / 7) ? 'Баланс' : 'Резерв';
    status.dataset.state = dailyCapacity < 48 ? 'deficit' : count === 7 ? 'balanced' : 'reserve';
    if (capacity) capacity.textContent = String(count * 7);
  }
  if (managers) {
    managers.min = '4';
    managers.max = '12';
    managers.value = '7';
    managers.addEventListener('input', updateCapacity);
    updateCapacity();
  }

  const dialog = byId('recommendation');
  const showRecommendation = byId('show-recommendation');
  const closeRecommendation = byId('close-recommendation');
  let returnFocus = null;
  if (dialog && showRecommendation) {
    showRecommendation.addEventListener('click', () => {
      returnFocus = document.activeElement;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });
    const closeDialog = () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      else dialog.removeAttribute('open');
      if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
    };
    if (closeRecommendation) closeRecommendation.addEventListener('click', closeDialog);
    dialog.addEventListener('close', () => {
      if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog();
      }
    });
  }
})();
