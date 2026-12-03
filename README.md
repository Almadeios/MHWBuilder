# Monster Hunter Wilds Set Search

A tool to help you find gear sets with the skills you want in Monster Hunter Wilds.  Set your search parameters and the tool will find you the armor combos with the best slots available.

## Development

To publish both apps, follow [Publishing updates](docs/publishing-updates.md).
Use `npm run release -- 0.1.7` with the next unused version, then
`npm run release:status` to check the result.

This project uses Vite for development and production builds, and Vitest for the test suite.

```sh
npm ci
npm run dev
```

Use `npm test` for the unit and component suite, `npm run test:e2e` for the browser suite,
`npm run benchmark` for the optimizer benchmarks, and `npm run build` to create the
deployable site in `dist/`. Install the E2E browser once with
`npx playwright install chromium`.

## Windows desktop build

The existing React app can also be packaged as a Windows desktop app with Electron.

```sh
npm run desktop:build
```

This creates an installable build in `release/`. The installer is the update-capable
format. To create a runnable folder without installing, use:

```sh
npm run desktop:portable
```

Automatic updates are wired to check once when the installed app starts, but remain
disabled until the installer is published as a GitHub Release. Releases are built by
`.github/workflows/desktop-release.yml` when a `v*` tag is pushed. The updater uses
the public `Almadeios/MHWBuilder-Desktop` repository and does not run background or
scheduled checks.

To publish the first desktop release:

```sh
git add .
git commit -m "Add desktop release workflow"
git push desktop main
git tag v0.1.0
git push desktop v0.1.0
```

The GitHub Action then uploads the installer, `latest.yml`, and blockmap to the
repository's Releases page. Future releases require increasing the version in
`package.json`, creating a new `v*` tag, and pushing that tag.

You can find it here: [MHWilds Set Search](https://cecilbowen.github.io/mhwilds-set-search/).

Originally, I wrote this in python to help sort out the logic and flow of how it was going to work.  I regretted that decision when it came time to "port" it over to JavaScript for static web hosting; not because either language is difficult, but because I despise writing the same code twice.  So that is why there is a (slightly outdated) python version of the tool that you can find in ./misc/stats.py.

## Goal of this Tool
The main purpose of this tool is perhaps a little different than some other armor set search tools.  When you search for a set with your chosen skills, the goal is for this tool to return you the results with the best free slots possible.  Best free slots as in, the "biggest" and "longest" free slots.  This tool aims to make sure you don't miss any results that can fit the biggest and also the most decorations into.  You should never have to make a search with this tool to then wonder, "but did this thing really give me the best results possible?".

## Contributions Welcome
I made this open source for a reason!  I'm no god of figuring out the best speed and efficiency algorithms, so if you see possible improvements, then feel free to contribute.  If you find any bugs or even have any ideas/changes you want to see, then open up an issue, create a pull request or even just leave a comment [here](https://redd.it/1jftiwm).

(Also, it's kind of annoying when you come across similar tools that are behind ad-ridden webpages or that refuse to be open source.)

## Obscure Features

 - `CTRL + clicking` the "Search" button on the search tab will copy a
   share-able search URL to the clipboard



powershell -ExecutionPolicy Bypass -File .\scripts\release-desktop.ps1

Then

git push desktop main
git push desktop v0.1.#


npx vite --host 127.0.0.1 --port 5173

npx electron . 

## Game data maintenance

Double-click **Open Data Editor.cmd**, or run `npm run data:editor`, to open the
local visual editor at http://127.0.0.1:4190. Search, create or duplicate an entry,
edit its form and click **Save to app**. Keep the editor terminal open while using it.

Game data is authored in `data/master/`. The editor generates the runtime files
automatically. Command-line tools remain available for advanced workflows. See [the authoring guide](docs/game-data-authoring.md) for examples, stable
ID rules, expansion metadata and current runtime limitations.
