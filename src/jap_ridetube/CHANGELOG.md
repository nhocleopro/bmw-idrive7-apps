# Changelog

## App 0.7.502

- The car's home button and back arrow at the left edge work again. With mgu-render 0.6.25 and later, the app's touch area reached under them, so a tap there came to BimTube, which has nothing there, and never reached the car's screen. The app's touch area now starts right of that strip.

## App 0.7.501 and service 0.5.1601

- When YouTube refuses the connection as a bot and the car then moves to another one (other Wi-Fi, another phone), YouTube is asked again within a few seconds. The refused video starts by itself, once, if its error is still on the screen and less than 2 minutes old, and the downloads go on. If the same connection drops and comes back, once every 10 minutes at most.
- A download that YouTube refuses this way stays in the queue and is tried again after 10 minutes. Before, it was marked as failed for good.
- The message for a refused connection suggests other Wi-Fi or another phone. With downloads on the car, it says that they still play.
- The picture no longer runs ahead of the sound when the car holds the sound for a while.
- After a refusal, no video is looked up ahead of a tap for 10 minutes, or until a video plays.

## App 0.7.408

- Search and play by voice, with the BMW assistant (bmw-voice 1.6.0): press the steering wheel's Mic button and say "tìm nhạc remix trên YouTube" (the results show) or "phát nhạc Đen Vâu trên YouTube" (the first video plays). BimTube has to be running; asked while it is closed, the request is carried out when the app is opened within two minutes. The app reads the request from a file only the assistant writes, and takes nothing from it but a search text.

## App 0.7.407 and service 0.5.1501

- Videos start sooner: the service reads your YouTube History (where you left each video) ahead, while the app is in use, instead of asking for it at each start (1.3 to 1.6 seconds in the car). At most once in 8 minutes, kept in memory only and forgotten on sign-out. When it is older than 10 minutes a start asks as before.
- The sound is fetched while the video's index is still being read, not after it.
- The log says where a start's time went inside the service: stopping the last video, the History, whether the link looked up ahead was used, the index, the sound.
- The service is now built here; the video decoder and yt-dlp in it are the same files.

## App 0.7.406

- Send logs to the developer is gone: the menu entry, the button on the error screen and the page. The app never asks the service for a log report, and the service sends none by itself. The log stays on the car, for Halo HUD.
- The documents say only what concerns BimTube.

## App 0.7.405

- The app's log can be read on the phone, in Halo HUD's Car log (with HUD Widgets 0.6.2 on the car). For each video it has one line with the time every step of opening it took: the service, the lookup, the sound, the picture's first seconds, the player, and the picture on the screen. A copy is kept in RAM (/dev/shm/jap_ridetube), at most two files of 192 KB; nothing leaves the car but to that phone.

## App 0.7.404

- The app is now called BimTube, with its own icon and mark. The app's id (jap_ridetube) and the service (jap-ridetube-d) keep their names, so it updates in place and keeps the settings, the sign-in and the downloads.
- Videos start sooner after a tap: the service now looks up the next video in the list, and the first three on a page that stands still, before they are asked for. Until now only a video the controller rested on for a second was looked up; that takes 0.4 seconds now. At most ten videos in ten minutes are looked up this way from the pages, so YouTube is not asked too much.

## App 0.7.403

- With the engine running, a low 12 V battery no longer pauses the video. The check only looked at the car's speed, so a parked car with its engine on was told to start the car, and the video paused again at each press of play. With the engine off it pauses as before.

## App 0.7.402

- Home, Search and the other pages show the car's home button and back arrow at the left edge, as the player already did. Taps there always left the app, but nothing showed it.
- With Zoom on, the player leaves those two buttons out.

## App 0.7.401

- Vietnamese titles, channel names and subtitles draw every letter with its tone ("Đường về nhà" was "Đuong ve nhà"). The Ubuntu font has no letter with a hook above (ả ể ở), so the baking tool draws that hook. Titles typed with separate accents, as a Mac does, draw right too. The menus are still in English.
