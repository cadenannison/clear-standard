// "Test anything" explorer. Every number here is ILLUSTRATIVE: it shows the
// shape of an answer the twin would give, not a measured result. Edit freely.
const SCENARIOS = [
  {
    label: 'Add a second CT scanner',
    title: '+1 CT scanner in imaging',
    metrics: [['Avg. imaging wait', '−38%', 62], ['Scanner utilization', '71%', 71], ['ED boarding time', '−12%', 88]],
    note: 'Twin flags a new bottleneck: transport staff at peak hours.',
  },
  {
    label: "Move the nurses' station",
    title: "Nurses' station → ward centre",
    metrics: [['Call-bell response', '−24%', 76], ['Steps per nurse / shift', '−2,900', 64], ['Rooms in line of sight', '9 / 12', 75]],
    note: 'Fall-risk rooms 4 and 7 move into direct view.',
  },
  {
    label: 'Flu-season surge',
    title: 'Surge: +35% walk-in patients',
    metrics: [['Peak waiting-room load', '118%', 100], ['Triage queue (p90)', '52 min', 82], ['Overflow beds needed', '6', 48]],
    note: 'Opening a fast-track lane brings the waiting room back under capacity.',
  },
  {
    label: 'Robotic pharmacy dispensing',
    title: 'Automated dispensing in pharmacy',
    metrics: [['Order turnaround', '−41%', 59], ['Picking errors', '−80%', 20], ['Pharmacist time freed', '3.1 h / day', 66]],
    note: 'The twin checks the robot fits through the corridor and the door before you buy it.',
  },
  {
    label: 'Two fewer nurses at night',
    title: 'Night shift −2 nurses',
    metrics: [['Response time (p90)', '+47%', 92], ['Fall-risk exposure', 'High', 85], ['Recommended', 'Do not ship', 100]],
    note: 'Some answers are "no". Better to learn that in the twin.',
  },
  {
    label: 'New OR turnover workflow',
    title: 'Parallel OR turnover',
    metrics: [['Turnover time', '−9 min', 70], ['OR utilization', '87% → 92%', 92], ['Extra cases / week', '+4', 58]],
    note: 'Needs one more cleaning cart, staged in sterile processing.',
  },
  {
    label: 'Rearrange the waiting room',
    title: 'Waiting room re-layout',
    metrics: [['Seats within sight of triage', '+60%', 80], ['Crowding at entrance', '−33%', 67], ['Wheelchair clearance', 'Pass', 100]],
    note: 'Layout swaps are free to try. Moving real chairs is not.',
  },
  {
    label: 'Your idea here…',
    title: 'Anything you can describe',
    metrics: [['New machine', 'try it', 100], ['New layout', 'try it', 100], ['New process', 'try it', 100]],
    note: 'If it can happen in your clinic, it can happen in the twin first.',
  },
];

const chips = document.getElementById('chips');
const title = document.getElementById('r-title');
const list = document.getElementById('r-metrics');
const note = document.getElementById('r-note');

function show(i) {
  const s = SCENARIOS[i];
  chips.querySelectorAll('.chip').forEach((c, j) => c.setAttribute('aria-pressed', String(i === j)));
  title.textContent = s.title;
  list.innerHTML = '';
  for (const [name, value, pct] of s.metrics) {
    const row = document.createElement('div');
    row.className = 'metric';
    row.innerHTML = `<dt></dt><dd></dd><div class="bar" aria-hidden="true"><i style="width:0"></i></div>`;
    row.querySelector('dt').textContent = name;
    row.querySelector('dd').textContent = value;
    list.appendChild(row);
    requestAnimationFrame(() => { row.querySelector('i').style.width = `${pct}%`; });
  }
  note.textContent = s.note;
}

SCENARIOS.forEach((s, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = s.label;
  b.addEventListener('click', () => show(i));
  chips.appendChild(b);
});
show(0);
