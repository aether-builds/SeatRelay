// backend se desks laakar screen par dikhana
async function loadDesks() {
  const res = await fetch("http://127.0.0.1:8000/api/desks");
  const desks = await res.json();
  const grid = document.getElementById("deskGrid");
  grid.innerHTML = desks.map(d =>
    `<div class="desk ${d.status}">${d.name}<br>${d.status}</div>`
  ).join("");
}
loadDesks();