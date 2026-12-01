const { complete, detectProvider } = require('./llm');
const { buildSnapshot } = require('./snapshot');
const { answerLocally } = require('./localAi');

const SYSTEM = `You are the business assistant for a safety-equipment supplier's POS system.
Answer ONLY from the JSON data provided. If the data does not contain the answer, say you do not have that data.
Never invent numbers, names or dates. Mention which section of the data you used. Be concise.
Alerts and flags support human decisions; they are not proof of wrongdoing.`;

async function ask(question) {
  const data = await buildSnapshot();
  if (detectProvider() === 'local') {
    return { answer: answerLocally(question, data), data_used: data };
  }
  const answer = await complete({
    system: SYSTEM,
    user: `DATA:\n${JSON.stringify(data)}\n\nQUESTION: ${question}`,
  });
  return { answer, data_used: data };
}
module.exports = { ask };
