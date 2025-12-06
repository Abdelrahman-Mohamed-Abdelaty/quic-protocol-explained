const streams = {
  1: { received: 0, total: 3, blocked: false, name: "index.html" },
  2: { received: 0, total: 3, blocked: false, name: "style.css" },
  3: { received: 0, total: 3, blocked: false, name: "app.js" },
};

// QUIC uses per-stream buffers instead of a single TCP buffer
let quicBuffers = {
  1: [],
  2: [],
  3: [],
};

let streamNextSeq = {
  1: 1,
  2: 1,
  3: 1,
};

let stepIndex = 0;
let waitingForUser = false;

const packets = [
  { seq: 1, stream: 1, streamSeq: 1, desc: "HTML chunk 1" },
  { seq: 2, stream: 2, streamSeq: 1, desc: "CSS chunk 1" },
  { seq: 3, stream: 2, streamSeq: 2, desc: "CSS chunk 2", LOST: true },
  { seq: 4, stream: 3, streamSeq: 1, desc: "JS chunk 1" },
  { seq: 5, stream: 1, streamSeq: 2, desc: "HTML chunk 2" },
  { seq: 6, stream: 3, streamSeq: 2, desc: "JS chunk 2" },
  { seq: 7, stream: 1, streamSeq: 3, desc: "HTML chunk 3" },
  { seq: 8, stream: 2, streamSeq: 3, desc: "CSS chunk 3" },
  { seq: 9, stream: 3, streamSeq: 3, desc: "JS chunk 3" },
];

const steps = [];

function createSteps() {
  steps.push({
    action: "intro",
    phase: "🚀 HTTP/3 + QUIC Demo",
    message: "Welcome! This demo shows how HTTP/3 (QUIC) ELIMINATES Head-of-Line blocking.<br><br>Unlike HTTP/2 over TCP, QUIC handles packet loss per-stream!",
    buttonText: "Press to start the demo...",
  });

  for (const pkt of packets) {
    if (pkt.LOST) {
      steps.push({
        action: "packet-lost",
        packet: pkt,
        phase: "❌ PACKET LOST!",
        message: `✖ Stream ${pkt.stream} Seq ${pkt.streamSeq} (${pkt.desc}) LOST IN NETWORK!`,
        buttonText: "Press to see QUIC's advantage...",
      });

      steps.push({
        action: "mark-stream-blocked",
        packet: pkt,
        phase: "🔶 ONLY STREAM 2 BLOCKED",
        message: `<span class="highlight-green">✓ Only Stream ${pkt.stream} is blocked!</span><br><span class="highlight-green">✓ Streams 1 & 3 continue normally!</span>`,
        buttonText: "Press to continue receiving packets...",
      });
    } else {
      steps.push({
        action: "packet-arrived",
        packet: pkt,
        phase: "📡 PACKET ARRIVED",
        message: `📦 Stream ${pkt.stream} Seq ${pkt.streamSeq} (${pkt.desc}) arrived`,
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
    action: "show-advantage",
    phase: "🎉 QUIC ADVANTAGE!",
    message: "Streams 1 & 3 are COMPLETE despite Stream 2's packet loss!",
    buttonText: "Press to retransmit the lost packet...",
    showAdvantage: true,
  });

  steps.push({
    action: "retransmit-request",
    phase: "🔄 RETRANSMISSION",
    message: "⏰ QUIC detected loss... requesting retransmission for Stream 2 only",
    buttonText: "Press ENTER to continue...",
  });

  steps.push({
    action: "retransmit-arrive",
    phase: "🔄 LOST PACKET RECOVERED",
    message: "✓ Stream 2 Seq 2 retransmitted and received!",
    buttonText: "Press to deliver buffered data...",
  });

  steps.push({
    action: "unblock-stream",
    phase: "✅ DELIVERING STREAM 2 DATA",
    buttonText: "Press ENTER to continue...",
  });

  steps.push({
    action: "complete",
    phase: "✅ COMPLETE!",
    message: "All data delivered!<br><br>🎯 <strong>Key Insight:</strong> In HTTP/3, only the affected stream was blocked. HTTP/2 would have blocked ALL streams!",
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
      statusEl.textContent = "DONE ✓";
      statusEl.className = "stream-status status-done";
    } else {
      block.style.width = `${100 - pct}%`;
      block.className = "progress-fill progress-pending";
      statusEl.textContent = "Loading";
      statusEl.className = "stream-status status-loading";
    }
  }

  // Update QUIC per-stream buffers
  const bufferEl = document.getElementById("tcp-buffer");
  let bufferHTML = "";
  
  for (let i = 1; i <= 3; i++) {
    const buf = quicBuffers[i];
    const streamClass = streams[i].blocked ? "quic-stream-blocked" : "quic-stream-ok";
    if (buf.length === 0) {
      bufferHTML += `<div class="quic-buffer ${streamClass}">Stream ${i}: [empty] (next: Seq ${streamNextSeq[i]})</div>`;
    } else {
      const packets = buf.map(p => `<span class="tcp-packet">[Seq ${p.streamSeq}]</span>`).join(" ");
      bufferHTML += `<div class="quic-buffer ${streamClass}">Stream ${i}: ${packets} (next: Seq ${streamNextSeq[i]})</div>`;
    }
  }
  
  bufferEl.innerHTML = bufferHTML;

  // Update expected sequence display
  document.getElementById("next-seq").textContent = "Per-Stream Ordering";

  // Update gap warning for specific stream
  const gapEl = document.getElementById("tcp-gap");
  let gapHTML = "";
  for (let i = 1; i <= 3; i++) {
    if (quicBuffers[i].length > 0 && quicBuffers[i][0].streamSeq !== streamNextSeq[i]) {
      gapHTML += `<div class="tcp-gap stream-gap">⚠ Stream ${i}: Have Seq ${quicBuffers[i][0].streamSeq} but need Seq ${streamNextSeq[i]}</div>`;
    }
  }
  gapEl.innerHTML = gapHTML;
}

function updatePhase(phase, message) {
  // document.getElementById("phase-title").textContent = phase;
  // document.getElementById("phase-message").innerHTML = message;
}

function showAdvantageBox() {
  const stream1Done = streams[1].received === streams[1].total;
  const stream3Done = streams[3].received === streams[3].total;
  
  document.getElementById("problem-box").innerHTML = `
<div class="advantage-box">
  <div class="advantage-title">
    🚀 QUIC ADVANTAGE vs HTTP/2:                                             
  </div>
  <div class="advantage-item good">✓ Stream 1 (HTML): ${stream1Done ? 'COMPLETE!' : 'Still receiving'}</div>
  <div class="advantage-item bad">✖ Stream 2 (CSS): Waiting for lost packet</div>
  <div class="advantage-item good">✓ Stream 3 (JS): ${stream3Done ? 'COMPLETE!' : 'Still receiving'}</div>
  <div class="comparison">
    <div class="http2-bad">HTTP/2: ALL 3 streams would be blocked! 🚫</div>
    <div class="http3-good">HTTP/3: Only 1 stream blocked! ✅</div>
  </div>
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

    case "mark-stream-blocked":
      // Only block the specific stream that lost data
      streams[step.packet.stream].blocked = true;
      updateDisplay();
      updatePhase(step.phase, step.message);
      break;

    case "packet-arrived":
      // Add to stream-specific buffer
      quicBuffers[step.packet.stream].push(step.packet);
      quicBuffers[step.packet.stream].sort((a, b) => a.streamSeq - b.streamSeq);
      updateDisplay();
      updatePhase(step.phase, step.message);
      break;

    case "try-deliver":
      const streamId = step.packet.stream;
      let deliveryMessage = "";
      
      // Only deliver from the specific stream if not blocked and in-order
      if (!streams[streamId].blocked) {
        while (
          quicBuffers[streamId].length > 0 && 
          quicBuffers[streamId][0].streamSeq === streamNextSeq[streamId]
        ) {
          const d = quicBuffers[streamId].shift();
          streams[d.stream].received++;
          streamNextSeq[streamId]++;
          deliveryMessage = `<span class="highlight-green">✓ Delivered Stream ${d.stream} Seq ${d.streamSeq} (${d.desc})</span>`;
        }
      }

      updateDisplay();

      if (deliveryMessage) {
        updatePhase(step.phase, deliveryMessage);
      } else if (streams[streamId].blocked) {
        updatePhase(
          "🔶 STREAM BLOCKED",
          `<span class="highlight-yellow">⏳ Stream ${streamId} waiting for missing Seq ${streamNextSeq[streamId]}</span><br><span class="highlight-green">Other streams continue normally!</span>`
        );
      }
      break;

    case "show-advantage":
      updatePhase(
        step.phase,
        `<span class="highlight-green">${step.message}</span>`
      );
      showAdvantageBox();
      break;

    case "retransmit-request":
      updatePhase(
        step.phase,
        `<span class="highlight-yellow">${step.message}</span>`
      );
      break;

    case "retransmit-arrive":
      quicBuffers[2].push({ seq: 3, stream: 2, streamSeq: 2, desc: "CSS chunk 2" });
      quicBuffers[2].sort((a, b) => a.streamSeq - b.streamSeq);
      streams[2].blocked = false;
      updateDisplay();
      updatePhase(
        step.phase,
        `<span class="highlight-green">${step.message}</span>`
      );
      break;

    case "unblock-stream":
      let unblockMessage = "";
      
      // Deliver all buffered data for the unblocked stream
      while (
        quicBuffers[2].length > 0 && 
        quicBuffers[2][0].streamSeq === streamNextSeq[2]
      ) {
        const d = quicBuffers[2].shift();
        streams[d.stream].received++;
        streamNextSeq[2]++;
        unblockMessage = `<span class="highlight-green">✓ Delivered Stream ${d.stream} Seq ${d.streamSeq} (${d.desc})</span>`;
        updateDisplay();

        if (quicBuffers[2].length > 0) {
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
      
      if (unblockMessage) {
        updatePhase(step.phase, unblockMessage);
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
  
  quicBuffers = {
    1: [],
    2: [],
    3: [],
  };
  
  streamNextSeq = {
    1: 1,
    2: 1,
    3: 1,
  };
  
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