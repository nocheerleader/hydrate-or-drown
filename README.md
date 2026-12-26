# Hydrate or Drown

You sit down to do one quick thing. Three hours later, the water bottle next to your keyboard is still full.

So I made a Windows app that floods your desktop.

**[Download for Windows x64](https://github.com/nocheerleader/hydrate-or-drown/releases/latest/download/Hydrate-or-Drown-Windows-x64.zip)** · [Watch the three-second preview with sound](https://github.com/nocheerleader/hydrate-or-drown/releases/latest/download/Wave-preview.mp4) · [Release notes and checksums](https://github.com/nocheerleader/hydrate-or-drown/releases/latest)

![A turquoise wave breaking into white foam](assets/surge.png)

I built this for people who forget to drink while they're hyperfocused, especially anyone dealing with ADHD or executive dysfunction. If a little notification is easy to ignore, try a wall of water.

Your webcam learns what it looks like when you drink from your bottle. Each recognised sip resets a one-hour timer. If an hour of desk time passes without one, a wave crashes across your main monitor, makes a splash and disappears. You can still click and type. Time away from the camera doesn't count.

**The wave is sudden and sound starts on.** Preview it when you're ready. Right-click the tray icon and untick **Wave sound** for a silent wave. Pause before presenting or sharing your screen.

## Get started

You'll need a Windows x64 computer, a webcam, your water bottle and a mug. This is an early, unsigned build. If you're unsure about running it, you can [inspect and build the source](#build-it-yourself).

1. Download the Windows ZIP above. Right-click it, choose **Extract All**, then open **Hydrate or Drown.exe** inside the extracted folder. Keep the files together.
2. Select **Set up my bottle**. Centre the part you grip in the square. The top and bottom can stick out. Select **Scan bottle** and turn it slightly.
3. Scan your coffee mug so the app learns what to ignore. Put the mug down.
4. Take three sips with your face and shoulders in view. Start with the bottle down. Raise it to your lips, hold for a second and lower it. The counter advances as you lower it.
5. Once the clock starts, minimise the window to the system tray. Launch the app yourself next time and select **Start reminders**.

**Stuck at 0 of 3?** With the bottle down, click **Start 3s countdown**. Bring it to your lips and hold it there until the countdown ends. Lower it before the next sip. Each countdown teaches the app one example.

## Test it in 30 seconds

Leave the window open until the timer reaches **59:30**. Raise your empty hand to your face for a second and lower it. Try your mug too. The timer should keep counting down through both. Now take a sip of water. Look for **Bottle detected** while the bottle is at your lips. When you lower it, **Sip registered** should appear and the timer should reset to **60:00**. **Preview flood** only tests the wave and sound.

Detection depends on your camera angle, lighting and container. The app estimates the gesture. It can't tell what's inside the bottle, whether you swallowed or how much you drank. The one-hour interval is just a reminder.

## Controls

Click the tray icon to reopen the window. Right-click for controls. **Pause** stops the timer, clears the wave and releases the camera. Closing the window quits the app.

| Shortcut | Action |
| --- | --- |
| Ctrl + Alt + D | Register a missed drink |
| Ctrl + Alt + M | Pause or resume |
| Ctrl + Alt + W | Clear the wave immediately and pause |

Shortcuts work if another app hasn't claimed them. Locking Windows or putting the computer to sleep pauses monitoring.

## What happens to the camera feed?

The camera starts when you choose setup or reminders. **Preview flood** can run with the camera off. The app runs on your PC, requests video only and processes frames in memory. It doesn't save photos or recordings. You can use the packaged app offline.

The app saves numerical calibration samples in `bottle.json` and your mute preference in `wave-sound.json` in its local user data folder. To erase calibration, pause and select **Forget bottle** twice. Keep these files private.

The [camera code](src/vision.ts) uses two bundled MediaPipe models. The [desktop code](src/main.ts) restricts the app's browser session to its own resources and blocks external web requests. See the [dependency notices](THIRD_PARTY.md) for details.

## Build it yourself

Use Windows x64, Node.js 24 and npm. From a fresh checkout, run these commands in PowerShell.

```powershell
npm ci
npm run check
npm test
npm run package
npm run verify
```

The first build downloads dependencies, Electron and the two [pinned Google models](models.cjs). The model files are checked against SHA-256 digests before packaging. Open `release\Hydrate or Drown-win32-x64\Hydrate or Drown.exe`. For another build, use a fresh output folder with `npm run package -- release-next` and `npm run verify -- release-next`.

The tests use simulated movements and desktop controls. They never turn on a webcam. [Gesture detection](src/detection.ts), [the desk timer](src/hour.ts) and [the wave shader](art/surge.frag) are separate so you can work on one piece at a time.

## Help improve it

[Open an issue](https://github.com/nocheerleader/hydrate-or-drown/issues) with the app version, Windows version, what you tried and what happened. For recognition issues, describe the bottle shape, camera angle and which step got stuck. **Please leave out camera footage, screenshots of your face and calibration files.**

Pull requests are welcome. Keep processing local and include a test for changes to the timer or recognition. The original project files are available under the [MIT licence](LICENSE). [Third-party components](THIRD_PARTY.md) keep their own licences.
