// Replace this after Render gives you your server URL.
const endpoint = "https://YOUR-SERVICE.onrender.com/chat";

const form = document.querySelector("#chat");
const code = document.querySelector("#code");
const input = document.querySelector("#message");
const send = document.querySelector("#send");
const messages = document.querySelector("#messages");
const status = document.querySelector("#status");
const history = [];

function showMessage(name, text) {
  const row = document.createElement("p");
  row.textContent = `${name}: ${text}`;
  messages.append(row);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || send.disabled) return;

  if (endpoint.includes("YOUR-SERVICE")) {
    status.textContent = "Set your Render URL in script.js first.";
    return;
  }

  send.disabled = true;
  status.textContent = "Waiting for a reply… The first request may take a moment.";

  try {
    const recent = [
      ...history.slice(-8),
      { role: "user", content: message },
    ];

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.value, messages: recent }),
      signal: AbortSignal.timeout(90000),
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");

    history.push(
      { role: "user", content: message },
      { role: "assistant", content: data.reply.slice(0, 2000) },
    );
    if (history.length > 8) history.splice(0, history.length - 8);

    showMessage("You", message);
    showMessage("AI", data.reply);
    if (input.value.trim() === message) input.value = "";
    status.textContent = "";
  } catch (error) {
    status.textContent = error instanceof TypeError || error.name === "TimeoutError"
      ? "Couldn't reach the server. Check your Render URL and try again."
      : error.message;
  } finally {
    send.disabled = false;
  }
});
