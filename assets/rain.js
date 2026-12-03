// Code waterfall background (matches the logo)
const canvas = document.getElementById("rain");
const ctx = canvas.getContext("2d");
const chars = "01XGAME$#<>/{}[]=+*アカサタナハマヤラワ";
const size = 16;
let drops = [];
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  drops = Array(Math.ceil(canvas.width / size)).fill(0).map(() => Math.random() * -60);
}
function draw() {
  // fade old characters to make trailing streams
  ctx.fillStyle = "rgba(0, 0, 0, 0.09)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "bold " + size + "px monospace";
  drops.forEach((y, i) => {
    const x = i * size, py = y * size;
    const ch = chars[Math.floor(Math.random() * chars.length)];
    // color for the trail, then a bright head on top
    const r = Math.random();
    ctx.fillStyle = r > 0.985 ? "#ff3ccf" : r > 0.97 ? "#39ff7a" : "#2bc4ff";
    ctx.fillText(ch, x, py - size);
    ctx.fillStyle = "#e6f7ff";
    ctx.fillText(chars[Math.floor(Math.random() * chars.length)], x, py);
    drops[i] = (py > canvas.height && Math.random() > 0.975) ? 0 : y + 1;
  });
}
resize();
window.addEventListener("resize", resize);
setInterval(draw, 50);
