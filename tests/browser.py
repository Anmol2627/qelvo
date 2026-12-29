import threading
import time

import uvicorn

from qelvo.worker import migrate, tick


def work() -> None:
    while True:
        if not tick():
            time.sleep(0.2)


if __name__ == "__main__":
    migrate()
    threading.Thread(target=work, daemon=True).start()
    uvicorn.run("qelvo.api:app", port=8012, log_level="warning")
