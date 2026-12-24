'use strict';

const byId = id => document.getElementById(id);
const decimal = value => value.toFixed(1).replace('.', ',');
const months = ['Июнь', 'Июль', 'Август'];
const traffic = { hot: [9, 14, 18], warm: [92, 127, 176] };
const cohorts = {
  warm: { name: 'Тёплые', reached: [100, 64, 18, 7] },
  hot: { name: 'Горячие', reached: [100, 82, 61, 43] }
};

function bindSwitch(key, update) {
  const buttons = document.querySelectorAll('[data-' + key + ']');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      for (const option of buttons) option.setAttribute('aria-pressed', option === button);
      update(button.dataset[key]);
    });
    if (button.getAttribute('aria-pressed') === 'true') update(button.dataset[key]);
  }
}

for (const grid of document.querySelectorAll('[data-sample]')) {
  const [, conversations, orders] = cohorts[grid.dataset.sample].reached;
  for (let i = 0; i < conversations; i++) {
    const cell = document.createElement('i');
    if (i < conversations - orders) cell.className = 'lost';
    grid.append(cell);
  }
}

for (const [kind, values] of Object.entries(traffic)) {
  const chart = byId(kind + '-chart');
  const max = kind === 'hot' ? 18 : 180;
  const axis = document.createElement('div');
  axis.className = 'axis';
  axis.setAttribute('aria-hidden', 'true');
  for (let tick = 0; tick <= 3; tick++) {
    const label = document.createElement('span');
    label.textContent = max * tick / 3;
    axis.append(label);
  }
  chart.before(axis);
  values.forEach((value, index) => {
    const column = document.createElement('div');
    column.className = 'column';
    column.innerHTML = `<div class="bar" data-${kind}-bar="${index}" style="height:${value * 100 / max}%">
        <b>${value}</b></div><span>${months[index]}</span>`;
    chart.append(column);
  });
}

bindSwitch('month', selected => {
  const index = Number(selected);
  for (const [kind, values] of Object.entries(traffic)) {
    const growth = (values[index] / values[0] - 1) * 100;
    byId(kind + '-growth').textContent = index === 0 ? 'База' :
      '+' + growth.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '%';
    const columns = byId(kind + '-chart').children;
    for (let i = 0; i < columns.length; i++) columns[i].classList.toggle('chosen', i === index);
  }
  byId('month-caption').textContent = ['В июне', 'В июле', 'В августе'][index];
  byId('ratio').textContent = decimal(traffic.warm[index] / traffic.hot[index]);
  byId('growth-summary').textContent = index === 0 ? 'Июнь — база для сравнения.' :
    'Прирост на графиках рассчитан к июню.';
});

const stages = ['Начали диалог', 'Оформили заказ или внесли деньги', 'Полностью оплатили за 14 дней'];
stages.forEach((name, index) => {
  const row = document.createElement('div');
  row.className = index === 1 ? 'stage bottleneck' : 'stage';
  const title = document.createElement('h3');
  title.textContent = name;
  row.append(title);
  for (const [kind, cohort] of Object.entries(cohorts)) {
    const count = cohort.reached[index + 1];
    const loss = cohort.reached[index] - count;
    const track = document.createElement('div');
    track.className = 'series ' + kind;
    track.innerHTML = `<span>${cohort.name}</span>
      <div class="line" aria-hidden="true"><i style="width:${count}%"></i><i class="drop" style="width:${loss}%"></i></div>
      <b>${count}</b><strong aria-label="Выбыли ${loss}">−${loss}</strong>`;
    row.append(track);
  }
  byId('stages').append(row);
});

bindSwitch('funnel', kind => {
  const [, conversations, orders] = cohorts[kind].reached;
  const loss = conversations - orders;
  byId('stages').dataset.focus = kind;
  byId('loss-count').textContent = loss;
  byId('loss-base').textContent = conversations;
  byId('loss-text').textContent = `После начала диалога выбыли ${decimal(loss * 100 / conversations)}%`;
  byId('action').textContent = kind === 'warm'
    ? 'Проверим, поможет ли менеджер выбрать подходящую программу и согласовать следующий шаг.'
    : 'Проверим, поможет ли менеджер выяснить, что мешает оформить заказ, и решить вопрос в том же диалоге.';
});

const dailyWork = 48;
const hoursPerShift = 7;
const minimumTeam = Math.ceil(dailyWork / hoursPerShift);
const slider = byId('managers');

function calculateStaff() {
  const count = Number(slider.value);
  const week = Number(document.querySelector('[data-week][aria-pressed="true"]').dataset.week);
  const capacity = count * hoursPerShift;
  const difference = capacity - dailyWork;
  const shifts = count * 7;
  const staff = Math.ceil(shifts / week);
  const fewerShifts = (staff - 1) * week;
  const status = byId('status');
  byId('manager-count').textContent = count;
  byId('load').textContent = decimal(dailyWork / count);
  byId('capacity').textContent = capacity;
  status.textContent = count < minimumTeam ? 'Дефицит' : count === minimumTeam ? 'Баланс' : 'Резерв';
  status.parentElement.classList.toggle('negative', difference < 0);
  byId('gap').textContent = difference < 0 ? `Не хватает ${-difference} ч в день` : `Запас ${difference} ч в день`;
  byId('roster-title').textContent = `Штат по графику ${week}/${7 - week}`;
  byId('staff-total').textContent = staff;
  byId('staff-reserve').textContent = staff + 2;
  const operation = shifts % week ? 'округляем вверх до ' + staff : 'получаем ' + staff;
  byId('formula').textContent = `${count} × 7 дней = ${shifts} смен в неделю. Каждый работает ${week} смен. Делим ${shifts} на ${week} и ${operation}.`;
  byId('shortfall').textContent = `${staff - 1} × ${week} = ${fewerShifts} смен из ${shifts}. Не хватает ещё ${shifts - fewerShifts}.`;
}

slider.addEventListener('input', calculateStaff);
bindSwitch('week', calculateStaff);
