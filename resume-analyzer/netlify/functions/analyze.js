// netlify/functions/analyze.js
// Serverless function — runs on Netlify's Node runtime, keeps the API key server-side.
// Calls Anthropic's Messages API and returns structured JSON to the frontend.

const ANTHROPIC_VERSION = "2023-06-01";
const MODEL = "claude-sonnet-5"; // swap for "claude-haiku-4-5-20251001" for a cheaper/faster option

exports.handler = async function (event) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "ANTHROPIC_API_KEY is not set in Netlify environment variables.",
      }),
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (e) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid JSON body" }) };
  }

  const resumeText = (payload.resumeText || "").trim();
  const jobDescription = (payload.jobDescription || "").trim();

  if (!resumeText || resumeText.length < 40) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "resumeText is missing or too short." }),
    };
  }
  // Basic size guard to avoid runaway token usage on the free tier.
  const trimmedResume = resumeText.slice(0, 15000);
  const trimmedJD = jobDescription.slice(0, 6000);

  const systemPrompt = `You are an exacting technical resume reviewer and former hiring manager.
You always respond with STRICT, MINIFIED JSON ONLY — no markdown fences, no prose before or after.
Never invent facts about the candidate that are not supported by the resume text.
Score conservatively: a 90+ overall score should be rare.

JSON schema (all fields required):
{
  "overall_score": integer 0-100,
  "ats_score": integer 0-100,
  "summary": string (2-3 sentences, direct, no fluff),
  "strengths": [string, ...] (3-6 items, specific to the resume content),
  "weaknesses": [string, ...] (3-6 items, specific and actionable, not generic),
  "keyword_gaps": [string, ...] (skills/terms present in the job description but missing/weak in the resume; empty array if no job description was provided),
  "matched_keywords": [string, ...] (skills/terms from the job description that ARE present; empty array if no job description was provided),
  "bullet_rewrites": [ { "original": string, "improved": string, "reason": string }, ... ] (2-4 of the weakest bullets from the resume, rewritten using stronger structure — action verb, scope, quantified outcome — with a one-line reason),
  "formatting_issues": [string, ...] (ATS/formatting red flags: tables, images, headers/footers with contact info, non-standard section titles, inconsistent dates, etc. Empty array if none detected from the text),
  "section_scores": { "impact": integer 0-100, "clarity": integer 0-100, "keyword_alignment": integer 0-100, "structure": integer 0-100 }
}`;

  const userPrompt = jobDescription
    ? `RESUME TEXT:\n"""${trimmedResume}"""\n\nTARGET JOB DESCRIPTION:\n"""${trimmedJD}"""\n\nAnalyze the resume against this specific job description and return the JSON object described in your instructions.`
    : `RESUME TEXT:\n"""${trimmedResume}"""\n\nNo specific job description was provided — evaluate against general best practices for this candidate's apparent field/seniority. keyword_gaps and matched_keywords should be empty arrays. Return the JSON object described in your instructions.`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2200,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ error: `Anthropic API error: ${errText}` }),
      };
    }

    const data = await response.json();
    const rawText = (data.content || [])
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();

    const cleaned = rawText.replace(/^```json/i, "").replace(/^```/, "").replace(/```$/, "").trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (e) {
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: "Model did not return valid JSON.", raw: cleaned }),
      };
    }

    return { statusCode: 200, headers, body: JSON.stringify(parsed) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: `Server error: ${err.message}` }),
    };
  }
};
