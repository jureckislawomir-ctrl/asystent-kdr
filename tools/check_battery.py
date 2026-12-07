"""Ostrzeżenia baterii (0.2.9): ≤ 30% bez ładowania – wskaźnik, ≤ 15% – czerwony pasek, ładowanie – nic.
Uruchom: python3 tools/check_battery.py URL"""
from e2e_common import *

CASES = [
    # poziom, ładowanie, wskaźnik w nagłówku?, czerwony pasek?
    (0.80, False, False, False),
    (0.31, False, False, False),
    (0.30, False, True, False),
    (0.15, False, True, True),
    (0.10, True, False, False),
]

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    for level, charging, ind, bar in CASES:
        ctx = b.new_context(viewport={"width": 1280, "height": 800})
        ctx.add_init_script(f"""navigator.getBattery = () => Promise.resolve({{ level: {level}, charging: {str(charging).lower()},
            addEventListener() {{}}, removeEventListener() {{}} }})""")
        page = ctx.new_page()
        page.goto(URL + "#/pulpit")
        page.wait_for_timeout(800)
        pct = round(level * 100)
        has_ind = page.get_by_text(f"Bateria {pct}%", exact=True).count() > 0
        has_bar = page.get_by_text(re.compile("PODŁĄCZ ŁADOWARKĘ")).count() > 0
        ok(has_ind == ind and has_bar == bar,
           f"{pct}%{' ładowanie' if charging else ''}: wskaźnik {'tak' if has_ind else 'nie'}, pasek {'tak' if has_bar else 'nie'}")
        ctx.close()
    b.close()

finish()
