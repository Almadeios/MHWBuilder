# Publish an update to both apps

Run these commands from `C:\Users\Shun\Desktop\BUILDER\MHWBuilder`.

## Normal update

1. Save your changes in the data editor using **Save to app**, or finish your code changes.
2. In the project terminal run `npm run release -- 0.1.7`. Replace `0.1.7` with the
   next unused version: `0.1.8`, `0.1.9`, etc. Both apps use this version.
3. Review the listed files. They will all be committed and sent to your public
   repositories. Type **PUBLISH** to proceed. Complete GitHub sign-in if prompted.
4. Keep the terminal open. The command generates game data, updates the version,
   commits your changes, pushes the website, and waits for its deployment. Once
   that succeeds, it pushes the desktop source and release tag together and waits
   for the installer and update metadata.
5. Completion is **BOTH UPDATES PUBLISHED**, with links to both apps. A successful
   push by itself is not completion. If a check fails, the command stops and shows
   the relevant GitHub Actions page rather than claiming success.

The command checks the branch and destinations and never force-pushes or replaces
a release tag. The existing GitHub checks run automatically; it does not repeat
test suites locally. Allow several minutes for the hosted builds.

## Check progress later

```powershell
npm run release:status
```

Look for **success** on both workflows and the expected desktop version. If an
update is still running, wait. If the command says **failure**, open its Actions
link and expand the failed step to see the error. Status reports the latest runs;
check their commit/version if another update has been started.

- Website: https://almadeios.github.io/MHWBuilder/
- Website build history: https://github.com/Almadeios/MHWBuilder/actions
- Desktop downloads: https://github.com/Almadeios/MHWBuilder-Desktop/releases/latest
- Desktop build history: https://github.com/Almadeios/MHWBuilder-Desktop/actions

Refresh the website after deployment. Restart the installed desktop app to trigger
its update check, or download the new installer from Releases. The local data
editor and Excel importer remain workspace tools; they are not included as public
editing tools inside the deployed builder.

## If something interrupts the update

- **Closed terminal or lost connection:** check Actions first. GitHub jobs continue
  running. If no files changed, rerun the same version to resume. Do not delete or
  move tags.
- **Website failed:** the script has not started a new desktop release. Fix the
  reported issue, then rerun the same version if its desktop tag does not exist.
- **Desktop build failed:** use **Re-run failed jobs** on GitHub if it was a temporary
  service error. If fixing it changes code, publish a new version.
- **Version/tag already exists:** use the next version for new changes.
- **Remote has changes missing locally:** stop and synchronize your repository
  before releasing. The command refuses to overwrite another update.
- **GitHub API rate limit or status unavailable:** the command cannot confirm
  completion, but the jobs may still finish. Use the Actions links to check them.
- **Fresh computer:** install Node and Git, clone the project, run `npm ci`, and
  ensure `origin` points to `Almadeios/MHWBuilder` and `desktop` points to
  `Almadeios/MHWBuilder-Desktop`. Git for Windows includes the credential manager
  used for sign-in by the update command.
