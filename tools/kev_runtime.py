"""Local dashboard server and refresh scheduling for the official catalog."""

from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread
import fcntl

# CONFIGURATION

HOST = '127.0.0.1'
PORT = 8765
REFRESH_SECONDS = 3600
RADAR_REFRESH_SECONDS = 3600


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def refresh_catalog(root, update, write):
    data = root / 'data'

    data.mkdir(
        parents=True,
        exist_ok=True
    )

    status = data / 'kev-status.json'

    with (data / '.kev-refresh.lock').open('a') as lock:
        try:
            fcntl.flock(
                lock,
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

        except BlockingIOError:
            print('Catalog refresh already in progress.')
            return 1

        attempt = utc_now()

        try:
            result = update()

        except Exception as exc:
            print('Catalog refresh failed:',exc)
            result = 1

        try:
            write(
                {
                    'state': 'success' if result==0 else 'failed',
                    'lastAttempt': attempt,
                    'finishedAt': utc_now()
                },
                status
            )

        except OSError as exc:
            print('Unable to save refresh status:',exc)
            return 1

        return result



def refresh_radar(root, update, write):
    """Refresh the historical aggregate without replacing a valid
    snapshot when retrieval fails."""

    data = root / 'data'
    data.mkdir(parents=True, exist_ok=True)

    status = data / 'radar-status.json'

    try:
        with (data / '.radar-refresh.lock').open('a') as lock:
            try:
                fcntl.flock(
                    lock,
                    fcntl.LOCK_EX | fcntl.LOCK_NB
                )
            except BlockingIOError:
                print('Radar refresh already in progress.')
                return 1

            attempt = utc_now()

            write(
                {
                    'state': 'running',
                    'lastAttempt': attempt
                },
                status
            )

            try:
                result = update()
            except Exception:
                print('Radar refresh failed.')
                result = 1

            write(
                {
                    'state': 'success' if result == 0 else 'failed',
                    'lastAttempt': attempt,
                    'finishedAt': utc_now()
                },
                status
            )

            return result

    except OSError:
        print('Unable to update Radar refresh status.')
        return 1


def refresh_loop(stop, callback, interval=REFRESH_SECONDS):
    while not stop.is_set():
        try:
            callback()

        except Exception as exc:
            print('Refresh worker error:',exc)

        if stop.wait(interval):
            break


def serve(root, update, write, radar_update=None, activity_update=None):
    from manual_refresh import make_refresh_handler

    handler, radar_update, activity_update = make_refresh_handler(
        root,
        radar_update,
        activity_update
    )

    stop = Event()

    with ThreadingHTTPServer((HOST,PORT),handler) as server:
        from live_events import (
            refresh as refresh_live_events,
            POLL_SECONDS as LIVE_SECONDS
        )

        from ttpsec_events import stream_loop

        Thread(
            target=stream_loop,
            args=(stop,),
            daemon=True
        ).start()

        Thread(
            target=refresh_loop,
            args=(
                stop,
                lambda: refresh_live_events(root),
                LIVE_SECONDS
            ),
            daemon=True
        ).start()

        worker = Thread(
            target=refresh_loop,
            args=(
                stop,
                lambda: refresh_catalog(root,update,write)
            ),
            daemon=True
        )

        worker.start()

        from intel_history import collect
        from geographic_history import collect as collect_geographic

        def history_cycle():
            try:
                collect(root)
            finally:
                collect_geographic(root)

        history_worker = Thread(
            target=refresh_loop,
            args=(
                stop,
                history_cycle,
                60
            ),
            daemon=True
        )

        history_worker.start()

        print(
            'Local intelligence history checked every 60 seconds.',
            flush=True
        )

        if radar_update is not None:
            radar_worker = Thread(
                target=refresh_loop,
                args=(
                    stop,
                    radar_update,
                    RADAR_REFRESH_SECONDS
                ),
                daemon=True
            )
            radar_worker.start()

            print(
                'Radar aggregate refresh every 60 minutes.',
                flush=True
            )

        if activity_update is not None:
            from update_activity import REFRESH_SECONDS as ACTIVITY_SECONDS
            Thread(
                target=refresh_loop,
                args=(stop, activity_update, ACTIVITY_SECONDS),
                daemon=True
            ).start()

        print(
            f'BlueCore Sentinel: http://{HOST}:{PORT}/',
            flush=True
        )

        print(
            'CISA refresh every 60 minutes. Ctrl+C to stop.',
            flush=True
        )

        try:
            server.serve_forever()

        except KeyboardInterrupt:
            pass

        finally:
            stop.set()
