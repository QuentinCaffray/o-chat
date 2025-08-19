import { getToken } from "./token.js";

export async function sendToMistral(prompt, history) {
  const token = getToken();
  if (!token) {
    throw new Error("NO_TOKEN");
  }

  const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "mistral-small-latest",
      messages: history.concat([{ role: "user", content: prompt }]),
    }),
  });

  if (res.status === 401) throw new Error("INVALID_TOKEN");
  if (res.status === 429) throw new Error("RATE_LIMIT");
  if (!res.ok) throw new Error("API_ERROR " + res.status);

  const data = await res.json();
  const content =
    data &&
    data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    data.choices[0].message.content;
  return content || "";
}
