# Business.md

Business.md is a simple framework for using AI in your business and work. Your business lives as plain Markdown files on your own computer: its processes, people, tools and knowledge. **Control Station** is the local app that shows it and lets you edit it in your browser.

Nothing is uploaded. Your files stay in a folder you choose.

## Get started

The easiest way is the quiz at the Business.md website. It gives you a prompt to paste into Claude Code, which sets everything up for you.

To start without the website, open Claude Code and paste:

```
Set up Business.md for me: clone https://github.com/jasecoop/business-md and follow its ONBOARDING.md.
```

Claude Code asks where to keep your Business.md (it suggests `~/Documents/<your-business>-control-station`), sets it up, learns what it can from your tools and website, then opens Control Station in your browser to finish.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm ci
npm run onboard:setup -- --folder=business.md "Your Business"
npm run onboard:open -- your-business onboarding
```

- `npm run onboard:open -- <id>` reopens Control Station; `npm run onboard:stop` stops it.
- `npm run dev` runs the app at http://127.0.0.1:5181 for development.
- `content/footwear-example` is a small example business you can browse with `?company=footwear-example`.

Your workspace is registered in `config/companies.json` with a relative path. The `business.md` folder is ignored by git, so updating Control Station (`git pull`) never touches it.

## What's in here

| Folder | What it holds |
|---|---|
| `src/` | Control Station, the React app |
| `scripts/` | Setup, onboarding and the local tools Claude Code uses |
| `skills/` | Claude Code skills for onboarding and mapping a business |
| `_templates/company-agent/` | The starter workspace every new business is created from |
| `ONBOARDING.md` | Instructions Claude Code follows to set someone up |

## Licence

[Functional Source License 1.1, Apache 2.0 future licence](LICENSE.md): free to use, change and self-host, but not to offer as a competing commercial service. Each version becomes Apache 2.0 two years after release.
