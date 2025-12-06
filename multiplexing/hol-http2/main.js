const streams = {
  1: { received: 0, total: 3, blocked: false, name: "index.html" },
  2: { received: 0, total: 3, blocked: false, name: "style.css" },
  3: { received: 0, total: 3, blocked: false, name: "app.js" },
};

let tcpBuffer = [];
let nextSeq = 1;
let stepIndex = 0;
let waitingForUser = false;

const packets = [
  { seq: 1, stream: 1, desc: "HTML chunk 1" },
  { seq: 2, stream: 2, desc: "CSS chunk 1" },
  { seq: 3, stream: 2, desc: "CSS chunk 2", LOST: true },
  { seq: 4, stream: 3, desc: "JS chunk 1" },
  { seq: 5, stream: 1, desc: "HTML chunk 2" },
  { seq: 6, stream: 3, desc: "JS chunk 2" },
  { seq: 7, stream: 1, desc: "HTML chunk 3" },
  { seq: 8, stream: 2, desc: "CSS chunk 3" },
  { seq: 9, stream: 3, desc: "JS chunk 3" },
];

const steps = [];

function createSteps() {
  steps.push({
    action: "intro",
    phase: "🚀 START",
    message: "Welcome! This demo shows HTTP/2 Head-of-Line blocking.",
    buttonText: "Press to start the demo...",
  });

  for (const pkt of packets) {
    if (pkt.LOST) {
      steps.push({
        action: "packet-lost",
        packet: pkt,
        phase: "❌ PACKET LOST!",
        message: `✖ SEQ=${pkt.seq} (Stream ${pkt.stream} - ${pkt.desc}) LOST IN NETWORK!`,
        buttonText: "Press to see the impact...",
      });

      steps.push({
        action: "mark-blocked",
        phase: "🚫 HEAD-OF-LINE BLOCKING!",
        message: `ALL STREAMS NOW BLOCKED! Waiting for SEQ=${pkt.seq}`,
        buttonText: "Press to continue receiving packets...",
      });
    } else {
      steps.push({
        action: "packet-arrived",
        packet: pkt,
        phase: "📡 PACKET ARRIVED",
        message: `📦 SEQ=${pkt.seq} (Stream ${pkt.stream} - ${pkt.desc}) arrived at TCP buffer`,
        buttonText: "Press ENTER to continue...",
      });

      steps.push({
        action: "try-deliver",
        packet: pkt,
        phase: "✅ DELIVERED TO APPLICATION",
        buttonText: "Press ENTER to continue...",
      });
    }
  }

  steps.push({
    action: "show-blocked",
    phase: "🚫 ALL STREAMS BLOCKED!",
    message: "Streams 1 & 3 have data ready but CANNOT receive it!",
    buttonText: "Press to retransmit the lost packet...",
    showProblem: true,
  });

  steps.push({
    action: "retransmit-request",
    phase: "🔄 RETRANSMISSION",
    message: "⏰ TCP timeout triggered... requesting retransmission",
    buttonText: "Press ENTER to continue...",
  });

  steps.push({
    action: "retransmit-arrive",
    phase: "🔄 LOST PACKET RECOVERED",
    message: "✓ SEQ=3 retransmitted and received!",
    buttonText: "Press to deliver all buffered data...",
  });

  steps.push({
    action: "unblock-all",
    phase: "✅ DELIVERING BUFFERED DATA",
    buttonText: "Press ENTER to continue...",
  });

  steps.push({
    action: "complete",
    phase: "✅ COMPLETE!",
    message: "All data delivered! Demo complete.",
    buttonText: "Restart Demo",
  });
}

function updateDisplay() {
  // Update streams
  for (let i = 1; i <= 3; i++) {
    const s = streams[i];
    const pct = Math.round((s.received / s.total) * 100);
    const fill = document.getElementById(`fill-${i}`);
    const block = document.getElementById(`block-${i}`);
    const pctEl = document.getElementById(`pct-${i}`);
    const statusEl = document.getElementById(`status-${i}`);

    fill.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;

    if (s.blocked) {
      block.style.width = `${100 - pct}%`;
      block.className = "progress-fill progress-blocked";
      statusEl.textContent = "BLOCKED!";
      statusEl.className = "stream-status status-blocked";
    } else if (s.received === s.total) {
      block.style.width = "0%";
      statusEl.textContent = "DONE";
      statusEl.className = "stream-status status-done";
    } else {
      block.style.width = `${100 - pct}%`;
      block.className = "progress-fill progress-pending";
      statusEl.textContent = "Loading";
      statusEl.className = "stream-status status-loading";
    }
  }

  // Update TCP buffer
  const bufferEl = document.getElementById("tcp-buffer");
  if (tcpBuffer.length === 0) {
    bufferEl.innerHTML = '<span class="tcp-empty">Buffer: [empty]</span>';
  } else {
    bufferEl.innerHTML =
      "Buffer: " +
      tcpBuffer
        .map(
          (p) => `<span class="tcp-packet">[SEQ=${p.seq} S${p.stream}]</span>`
        )
        .join(" ");
  }

  document.getElementById("next-seq").textContent = `SEQ=${nextSeq}`;

  // Update gap warning
  const gapEl = document.getElementById("tcp-gap");
  if (tcpBuffer.length > 0 && tcpBuffer[0].seq !== nextSeq) {
    gapEl.innerHTML = `<div class="tcp-gap">⚠ GAP! Have SEQ=${tcpBuffer[0].seq} but need SEQ=${nextSeq} first!</div>`;
  } else {
    gapEl.innerHTML = "";
  }
}

function updatePhase(phase, message) {
  document.getElementById("phase-title").textContent = phase;
  document.getElementById("phase-message").innerHTML = message;
}

function showProblemBox() {
  const bufferSeqs = tcpBuffer.map((p) => `SEQ=${p.seq}`).join(", ");
  document.getElementById("problem-box").innerHTML = `
<div class="problem-box">
  <div class="problem-title">
    PROBLEM:                                             
  </div>
  <div class="problem-item">• TCP buffer has: ${bufferSeqs}</div>
  <div class="problem-item">• But TCP needs SEQ=${nextSeq} first (in-order delivery)</div>
  <div class="problem-item">• Stream 1 & 3 data is STUCK even though it arrived!</div>
</div>
`;
}

function hideProblemBox() {
  document.getElementById("problem-box").innerHTML = "";
}

async function executeStep(step) {
  hideProblemBox();

  switch (step.action) {
    case "intro":
      updatePhase(step.phase, step.message);
      break;

    case "packet-lost":
      updatePhase(
        step.phase,
        `<span class="highlight-red">${step.message}</span>`
      );
      break;

    case "mark-blocked":
      for (let i = 1; i <= 3; i++) {
        if (streams[i].received < streams[i].total) {
          streams[i].blocked = true;
        }
      }
      updateDisplay();
      updatePhase(
        step.phase,
        `<span class="highlight-red">${step.message}</span>`
      );
      break;

    case "packet-arrived":
      tcpBuffer.push(step.packet);
      tcpBuffer.sort((a, b) => a.seq - b.seq);
      updateDisplay();
      updatePhase(step.phase, step.message);
      break;

    case "try-deliver":
      let deliveryMessage = "";
      while (tcpBuffer.length > 0 && tcpBuffer[0].seq === nextSeq) {
        const d = tcpBuffer.shift();
        streams[d.stream].received++;
        nextSeq++;
        deliveryMessage = `<span class="highlight-green">✓ Delivered SEQ=${d.seq} to Stream ${d.stream}</span>`;
      }

      updateDisplay();

      if (deliveryMessage) {
        updatePhase(step.phase, deliveryMessage);
      } else if (tcpBuffer.length > 0 && tcpBuffer[0].seq !== nextSeq) {
        updatePhase(
          "🚫 HEAD-OF-LINE BLOCKING!",
          `<span class="highlight-red">⏳ STUCK! SEQ=${tcpBuffer[0].seq} waiting for missing SEQ=${nextSeq}</span>`
        );
      }
      break;

    case "show-blocked":
      updatePhase(
        step.phase,
        `<span class="highlight-red">${step.message}</span>`
      );
      showProblemBox();
      break;

    case "retransmit-request":
      updatePhase(
        step.phase,
        `<span class="highlight-yellow">${step.message}</span>`
      );
      break;

    case "retransmit-arrive":
      tcpBuffer.push({ seq: 3, stream: 2, desc: "CSS chunk 2" });
      tcpBuffer.sort((a, b) => a.seq - b.seq);
      updateDisplay();
      updatePhase(
        step.phase,
        `<span class="highlight-green">${step.message}</span>`
      );
      break;

    case "unblock-all":
      for (let i = 1; i <= 3; i++) {
        streams[i].blocked = false;
      }

      let unblockMessage = "";
      while (tcpBuffer.length > 0 && tcpBuffer[0].seq === nextSeq) {
        const d = tcpBuffer.shift();
        streams[d.stream].received++;
        nextSeq++;
        unblockMessage = `<span class="highlight-green">✓ Delivered SEQ=${d.seq} to Stream ${d.stream}</span>`;
        updateDisplay();

        if (
          tcpBuffer.length > 0 ||
          streams[d.stream].received < streams[d.stream].total
        ) {
          updatePhase(step.phase, unblockMessage);
          await new Promise((resolve) => {
            waitingForUser = true;
            const btn = document.getElementById("next-btn");
            btn.textContent = "Press ENTER to continue...";
            btn.onclick = () => {
              waitingForUser = false;
              resolve();
            };
          });
        }
      }
      break;

    case "complete":
      updatePhase(
        step.phase,
        `<span class="highlight-green">${step.message}</span>`
      );
      break;
  }

  document.getElementById("next-btn").textContent = step.buttonText;
}

function resetDemo() {
  streams[1] = { received: 0, total: 3, blocked: false, name: "index.html" };
  streams[2] = { received: 0, total: 3, blocked: false, name: "style.css" };
  streams[3] = { received: 0, total: 3, blocked: false, name: "app.js" };
  tcpBuffer = [];
  nextSeq = 1;
  stepIndex = 0;
  updateDisplay();
  executeStep(steps[0]);
}

document.getElementById("next-btn").onclick = async function () {
  if (stepIndex >= steps.length - 1 && steps[stepIndex].action === "complete") {
    resetDemo();
    return;
  }

  stepIndex++;
  if (stepIndex < steps.length) {
    await executeStep(steps[stepIndex]);
  }
};

// Restart button handler
document.getElementById("restart-btn").onclick = function () {
  resetDemo();
};

// Initialize
createSteps();
updateDisplay();
executeStep(steps[0]);

// Add keyboard support
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    document.getElementById("next-btn").click();
  }
});
