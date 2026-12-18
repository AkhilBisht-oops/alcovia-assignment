# Alcovia assistant tools

A Node.js and Express service for the eight tools in the [assignment](ASSIGNMENT.md). It reads the supplied JSON files directly. No database, API keys or model setup is required.

## Run and test

Use Node.js 20+ with npm. From the repository root, install dependencies once with `npm ci`. Start the service with **`npm start`**. It listens on `http://127.0.0.1:8000` by default. Set `PORT` to change the port.

Run **`npm test`** separately. The [tests](tests/) start local servers with temporary logs and cover the [sample calls](data/sample_calls.json), access checks, time boundaries, concurrent moves, restart and reset.

`GET /tools` lists the tools and argument schemas. Try this request to list both children linked to `P004` (`ST005` and `ST006`).

```http
POST http://127.0.0.1:8000/tools/list_students
Content-Type: application/json

{"caller_id":"P004","role":"parent","args":{}}
```

Check `ok` in the response. `POST /reset` restores the original schedule and clears `actions_log.jsonl`.

## Data findings and decisions

- **Access.** The app supplies authenticated identity. Teens see their own records. Parent and coach links must agree in both files. The session owner determines access to a move. Responses omit contact details and private notes, including the embedded instruction in `S010`.
- **Sessions.** All time comparisons use [meta.json](data/meta.json). `S006` is past despite its status, `S007` uses UTC and `S057` appears twice. Identical copies count once. Upcoming requires a future scheduled start. Only unfiltered results include cancellations.
- **Progress.** Dates include DD/MM/YYYY and `L010` has a lowercase student ID. Both are normalized on load. Ranges include both endpoints. The roadmap for `ST002` disagrees with `L057`, so the API preserves each dated record.
- **FAQs.** Internal entries are coach-only. Keyword search uses the latest visible answer per question and may miss unfamiliar wording. `F017` and `F018` replace older policies.
- **Rescheduling.** Both starts require 12 hours’ notice. Each student gets three moves per calendar month, counted when requested in IST. Moves require an active student and a free slot for both student and mentor. The winter break covers 30 December through 3 January. Existing holiday booking `S068` is preserved.
- **Storage.** One server process appends successful actions before updating memory. Restart replays the log. Tasks and feedback stay local. Reset is an unauthenticated test endpoint, so keep the service on localhost.
