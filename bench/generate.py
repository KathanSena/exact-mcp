#!/usr/bin/env python3
"""Generate the Exact MCP benchmark: 1,000 questions with exact ground truth.

Ground truth is computed here with Python's Fraction / datetime / zoneinfo, independently of the
TypeScript engines in src/. Every question states its conventions (rounding rule, business-day rule,
etc.) so a careful solver, human or model, can reach exactly one answer.
Usage: python3 bench/generate.py > bench/questions.jsonl
"""
import calendar, json, random, sys
from datetime import date, datetime, timedelta
from fractions import Fraction as F
from zoneinfo import ZoneInfo

random.seed(48)
out = []

def emit(cat, tool, args, question, truth, kind):
    out.append({"id": f"{cat}-{len([o for o in out if o['category']==cat])+1:04d}", "category": cat, "tool": tool,
                "args": args, "question": question + " Reply with only the final answer.", "truth": truth, "kind": kind})

def round_half_up(x: F, dp: int) -> F:
    s = F(10) ** dp
    y = x * s
    n = y.numerator * 2 + y.denominator  # floor(y + 1/2) for positives, mirrored for negatives
    if y >= 0:
        r = (2 * y.numerator + y.denominator) // (2 * y.denominator)
    else:
        r = -((2 * -y.numerator + y.denominator) // (2 * y.denominator))
    return F(r) / s

def fmt(x: F, dp: int) -> str:
    r = round_half_up(x, dp)
    s = F(10) ** dp
    n = int(r * s)
    neg = n < 0
    t = str(abs(n)).rjust(dp + 1, "0")
    if dp:
        t = t[:-dp] + "." + t[-dp:]
    return ("-" if neg and any(c in "123456789" for c in t) else "") + t

def dec_str(x: F, sig: int = 15) -> str:
    from decimal import Decimal, getcontext
    getcontext().prec = 60
    d = Decimal(x.numerator) / Decimal(x.denominator)
    return str(d.quantize(Decimal(1).scaleb(d.adjusted() - sig + 1))) if d != 0 else "0"

# ---------------------------------------------------------------- units (200)
L = {"m": F(1), "km": F(1000), "cm": F(1, 100), "mm": F(1, 1000), "in": F(254, 10000), "ft": F(3048, 10000), "yd": F(9144, 10000), "mi": F(1609344, 1000), "nmi": F(1852)}
M = {"kg": F(1), "g": F(1, 1000), "t": F(1000), "lb": F(45359237, 10**8), "oz": F(45359237, 16 * 10**8), "st": F(14 * 45359237, 10**8)}
gal = F(3785411784, 10**9)
V = {"l": F(1), "ml": F(1, 1000), "gal_us": gal, "qt_us": gal / 4, "pt_us": gal / 8, "cup_us": gal / 16, "floz_us": gal / 128, "tbsp_us": gal / 256, "tsp_us": gal / 768, "gal_uk": F(454609, 100000)}
A = {"m2": F(1), "km2": F(10**6), "ha": F(10**4), "ft2": F(3048, 10000) ** 2, "acre": F(3048, 10000) ** 2 * 43560, "mi2": F(1609344, 1000) ** 2}
S = {"m/s": F(1), "km/h": F(1000, 3600), "mph": F(1609344, 1000) / 3600, "kn": F(1852, 3600)}
D = {"B": F(1), "KB": F(1000), "MB": F(10**6), "GB": F(10**9), "KiB": F(1024), "MiB": F(1024**2), "GiB": F(1024**3)}
E = {"J": F(1), "kJ": F(1000), "kcal": F(4184), "kWh": F(3600000)}
P = {"Pa": F(1), "kPa": F(1000), "bar": F(10**5), "atm": F(101325), "psi": F("4.4482216152605") / F("0.00064516")}
T = ["C", "F", "K"]
NAMES = {"m": "metres", "km": "kilometres", "cm": "centimetres", "mm": "millimetres", "in": "inches", "ft": "feet", "yd": "yards", "mi": "miles", "nmi": "nautical miles",
         "kg": "kilograms", "g": "grams", "t": "tonnes", "lb": "pounds", "oz": "ounces", "st": "stone", "l": "litres", "ml": "millilitres", "gal_us": "US gallons", "qt_us": "US quarts",
         "pt_us": "US pints", "cup_us": "US cups", "floz_us": "US fluid ounces", "tbsp_us": "US tablespoons", "tsp_us": "US teaspoons", "gal_uk": "imperial gallons",
         "m2": "square metres", "km2": "square kilometres", "ha": "hectares", "ft2": "square feet", "acre": "acres", "mi2": "square miles",
         "m/s": "metres per second", "km/h": "kilometres per hour", "mph": "miles per hour", "kn": "knots",
         "B": "bytes", "KB": "kilobytes (1 KB = 1000 B)", "MB": "megabytes (1 MB = 10^6 B)", "GB": "gigabytes (1 GB = 10^9 B)", "KiB": "kibibytes (1024 B)", "MiB": "mebibytes (1024^2 B)", "GiB": "gibibytes (1024^3 B)",
         "J": "joules", "kJ": "kilojoules", "kcal": "kilocalories (thermochemical)", "kWh": "kilowatt-hours", "Pa": "pascals", "kPa": "kilopascals", "bar": "bar", "atm": "standard atmospheres", "psi": "pounds-force per square inch",
         "C": "degrees Celsius", "F": "degrees Fahrenheit", "K": "kelvin"}
tables = [L, M, V, A, S, D, E, P]
def rand_val():
    k = random.choice([0, 1, 2, 3])
    return str(round(random.uniform(0.5, 5000), k)) if random.random() < 0.8 else str(random.randint(1, 999))
def tK(v: F, u):
    return v if u == "K" else v + F(27315, 100) if u == "C" else (v - 32) * F(5, 9) + F(27315, 100)
def fK(k: F, u):
    return k if u == "K" else k - F(27315, 100) if u == "C" else (k - F(27315, 100)) * F(9, 5) + 32
for i in range(200):
    if i % 10 == 0:
        a, b = random.sample(T, 2)
        v = str(round(random.uniform(1 if a == "K" else -40, 400), random.choice([0, 1, 2])))
        res = fK(tK(F(v), a), b)
    else:
        tbl = random.choice(tables)
        a, b = random.sample(list(tbl), 2)
        v = rand_val()
        res = F(v) * tbl[a] / tbl[b]
    emit("units", "convert", {"value": v, "from": a, "to": b}, f"Convert {v} {NAMES[a]} to {NAMES[b]}.", dec_str(res) if res != 0 else "0", "number_rel")

# ---------------------------------------------------------------- money (250)
CUR = {"USD": 2, "EUR": 2, "GBP": 2, "JPY": 0, "KWD": 3, "CAD": 2}
RULE = "Round half up (ties away from zero) to the currency's minor unit."
def amt(dp, lo=5, hi=900, extra=1):
    v = round(random.uniform(lo, hi), dp + extra)
    return f"{v:.{dp+extra}f}" if dp + extra > 0 else str(int(v))
def split_lr(total_minor: int, weights):
    sw = sum(weights)
    ideal = [F(total_minor) * w / sw for w in weights]
    fl = [int(x // 1) for x in ideal]
    left = total_minor - sum(fl)
    order = sorted(range(len(weights)), key=lambda i: (-(ideal[i] - fl[i]), i))
    for i in order[:left]:
        fl[i] += 1
    return fl
for i in range(250):
    cur = random.choices(list(CUR), weights=[5, 3, 3, 2, 1, 2])[0]
    dp = CUR[cur]
    kind = ["line_total", "apply_percent", "tax_exclusive", "tax_inclusive", "sum", "discount_stack", "split"][i % 7]
    if kind == "line_total":
        price = amt(dp, 1, 200, 1 if random.random() < .7 else 2)
        qty = random.choice([str(random.randint(2, 40)), str(round(random.uniform(0.5, 12), 2))])
        t = fmt(F(price) * F(qty), dp)
        emit("money", "money", {"operation": kind, "currency": cur, "unit_price": price, "quantity": qty}, f"A unit price is {price} {cur} and the quantity is {qty}. What is the line total in {cur}? {RULE}", t, "string_num")
    elif kind == "apply_percent":
        a = amt(dp, 10, 900, 0); p = random.choice(["3.5", "7.25", "12.5", "-15", "-8.75", "19", "2.9"])
        t = fmt(F(a) * (1 + F(p) / 100), dp)
        word = "Increase" if not p.startswith("-") else "Reduce"
        emit("money", "money", {"operation": kind, "currency": cur, "amount": a, "percent": p}, f"{word} {a} {cur} by {p.lstrip('-')}%. What is the result in {cur}? {RULE}", t, "string_num")
    elif kind == "tax_exclusive":
        a = amt(dp, 10, 900, 0); r = random.choice(["5", "7.5", "8.25", "8.875", "19", "20", "21", "23"])
        tax = F(fmt(F(a) * F(r) / 100, dp))
        t = fmt(F(a) + tax, dp)
        emit("money", "money", {"operation": kind, "currency": cur, "amount": a, "percent": r}, f"A net price of {a} {cur} has {r}% tax added. Compute the tax and round it to the minor unit first ({RULE.lower()}), then add it to the net price. What is the gross total in {cur}?", t, "string_num")
    elif kind == "tax_inclusive":
        a = amt(dp, 10, 900, 0); r = random.choice(["5", "7.5", "8.25", "19", "20", "21", "23"])
        net = fmt(F(a) / (1 + F(r) / 100), dp)
        emit("money", "money", {"operation": kind, "currency": cur, "amount": a, "percent": r}, f"A gross price of {a} {cur} includes {r}% tax. What is the net (pre-tax) price in {cur}? Compute gross divided by (1 + rate) and round once. {RULE}", net, "string_num")
    elif kind == "sum":
        vals = [amt(dp, 0.1, 40, random.choice([0, 1])) for _ in range(random.randint(5, 12))]
        t = fmt(sum(F(v) for v in vals), dp)
        emit("money", "money", {"operation": kind, "currency": cur, "values": vals}, f"Add these amounts exactly, in {cur}: {', '.join(vals)}. Round the final total once. {RULE}", t, "string_num")
    elif kind == "discount_stack":
        a = amt(dp, 20, 900, 0); ps = random.sample(["5", "10", "12.5", "15", "20", "25", "7"], random.randint(2, 3)); each = random.random() < .5
        cur_v = F(a)
        for p in ps:
            cur_v = cur_v * (1 - F(p) / 100)
            if each:
                cur_v = F(fmt(cur_v, dp))
        t = fmt(cur_v, dp)
        how = "Round to the minor unit after each discount." if each else "Do not round until the end."
        emit("money", "money", {"operation": kind, "currency": cur, "amount": a, "values": ps, "round_each_step": each}, f"An item costs {a} {cur}. Apply these discounts in order: {', '.join(p + '%' for p in ps)}. {how} {RULE} What is the final price?", t, "string_num")
    else:
        total = amt(dp, 10, 900, 0)
        minor = int(F(total) * 10**dp)
        if random.random() < 0.5:
            parts = random.randint(3, 9)
            sh = split_lr(minor, [1] * parts)
            t = ",".join(fmt(F(x, 10**dp), dp) for x in sh)
            emit("money", "money", {"operation": kind, "currency": cur, "amount": total, "parts": parts}, f"Split {total} {cur} between {parts} people so the shares add up exactly. Work in minor units: give every share the floor, then give the leftover minor units one each to the earliest shares (all remainders are equal here). List the shares in order, separated by commas.", t, "list_num")
        else:
            w = [random.randint(1, 9) for _ in range(random.randint(3, 7))]
            sh = split_lr(minor, w)
            t = ",".join(fmt(F(x, 10**dp), dp) for x in sh)
            emit("money", "money", {"operation": kind, "currency": cur, "amount": total, "values": w}, f"Split {total} {cur} in the ratio {':'.join(map(str, w))} so the shares add up exactly. Work in whole minor units: each share's exact portion is total x weight / sum of weights; give every share the floor of its exact portion, then give the leftover minor units one each in order of largest fractional remainder (if remainders are equal, the earlier share first). List the shares in order, separated by commas.", t, "list_num")

# ---------------------------------------------------------------- dates (250)
ZONES = ["Europe/London", "America/New_York", "Asia/Tokyo", "Australia/Sydney", "Asia/Kolkata", "America/Los_Angeles", "Europe/Berlin", "UTC", "Africa/Lagos", "America/Sao_Paulo"]
def rdate(a=date(2026, 1, 1), b=date(2027, 12, 31)):
    return a + timedelta(days=random.randint(0, (b - a).days))
def is_bd(d, hol):
    return d.weekday() < 5 and d not in hol
def gap_or_ambiguous(dt, tz):
    a = dt.replace(tzinfo=tz, fold=0); b = dt.replace(tzinfo=tz, fold=1)
    if a.utcoffset() != b.utcoffset():
        return True
    rt = a.astimezone(ZoneInfo("UTC")).astimezone(tz).replace(tzinfo=None)
    return rt != dt
for i in range(250):
    kind = ["add_business_days", "business_days_between", "add_calendar", "days_between", "weekday", "convert_timezone"][i % 6]
    if kind in ("add_business_days", "business_days_between"):
        s = rdate(date(2026, 1, 1), date(2027, 9, 30))
        hol = sorted({rdate(s - timedelta(days=5), s + timedelta(days=120)) for _ in range(random.randint(0, 5))})
        hs = [h.isoformat() for h in hol]; hset = set(hol)
        htxt = ("Public holidays (not business days): " + ", ".join(hs) + ".") if hs else "There are no public holidays."
        if kind == "add_business_days":
            n = random.choice([random.randint(3, 60), -random.randint(3, 40)])
            d = s; left = abs(n); stp = 1 if n > 0 else -1
            while left:
                d += timedelta(days=stp)
                if is_bd(d, hset): left -= 1
            direction = f"{n} business days after" if n > 0 else f"{-n} business days before"
            emit("dates", "dates", {"operation": kind, "start": s.isoformat(), "days": n, "holidays": hs}, f"What date is {direction} {s.isoformat()}? The start date is day 0. Saturdays, Sundays and holidays are not business days. {htxt} Give the date as YYYY-MM-DD.", d.isoformat(), "string")
        else:
            e = s + timedelta(days=random.randint(5, 140))
            c = 0; d = s
            while d < e:
                d += timedelta(days=1)
                if is_bd(d, hset): c += 1
            emit("dates", "dates", {"operation": kind, "start": s.isoformat(), "end": e.isoformat(), "holidays": hs}, f"How many business days are there after {s.isoformat()} up to and including {e.isoformat()}? Saturdays, Sundays and holidays are not business days. {htxt}", str(c), "string_num")
    elif kind == "add_calendar":
        s = random.choice([date(2026, 1, 31), date(2026, 3, 31), date(2028, 2, 29), date(2026, 5, 31), date(2027, 8, 31), rdate()])
        y = random.choice([0, 0, 1, -1]); m = random.randint(-14, 14); dd = random.choice([0, 0, 7, -10])
        tm = s.year * 12 + s.month - 1 + y * 12 + m
        ny, nm = tm // 12, tm % 12 + 1
        nd = min(s.day, calendar.monthrange(ny, nm)[1])
        r = date(ny, nm, nd) + timedelta(days=dd)
        bits = []
        if y: bits.append(f"{y:+d} year(s)")
        bits.append(f"{m:+d} month(s)")
        if dd: bits.append(f"{dd:+d} day(s)")
        emit("dates", "dates", {"operation": kind, "start": s.isoformat(), "years": y, "months": m, "days": dd}, f"Start at {s.isoformat()} and add {', '.join(bits)}. Apply years and months first; if the resulting month is shorter than the start day, clamp to the last day of that month; then apply the days. Give YYYY-MM-DD.", r.isoformat(), "string")
    elif kind == "days_between":
        s = rdate(date(2025, 1, 1), date(2027, 12, 31)); e = s + timedelta(days=random.randint(-400, 900))
        emit("dates", "dates", {"operation": kind, "start": s.isoformat(), "end": e.isoformat()}, f"How many calendar days is {e.isoformat()} minus {s.isoformat()} (negative if the second date is earlier)?", str((e - s).days), "string_num")
    elif kind == "weekday":
        d = rdate(date(1990, 1, 1), date(2060, 12, 31))
        emit("dates", "dates", {"operation": kind, "date": d.isoformat()}, f"Which day of the week is {d.isoformat()}? Answer with the full English day name.", d.strftime("%A"), "string")
    else:
        while True:
            fz, tz = random.sample(ZONES, 2)
            dt = datetime.combine(rdate(date(2026, 1, 1), date(2027, 12, 31)), datetime.min.time()) + timedelta(minutes=random.randint(0, 1439) // 5 * 5)
            if not gap_or_ambiguous(dt, ZoneInfo(fz)): break
        r = dt.replace(tzinfo=ZoneInfo(fz)).astimezone(ZoneInfo(tz))
        emit("dates", "dates", {"operation": kind, "datetime": dt.strftime("%Y-%m-%dT%H:%M:%S"), "from_timezone": fz, "to_timezone": tz}, f"It is {dt.strftime('%Y-%m-%d %H:%M')} local time in {fz}. What is the local date and time in {tz} at that same instant, using the IANA time-zone rules in force on that date? Give ISO 8601 with the UTC offset, like 2026-03-29T17:30:00+09:00.", r.strftime("%Y-%m-%dT%H:%M:%S") + r.strftime("%z")[:3] + ":" + r.strftime("%z")[3:], "instant")

# ---------------------------------------------------------------- finance (300)
for i in range(300):
    kind = ["loan_payment", "compound", "percent_change", "effective_annual_rate", "remaining_balance", "percent_of"][i % 6]
    if kind == "loan_payment":
        p = random.choice([random.randint(5, 900) * 1000, random.randint(2000, 90000)]); r = random.choice(["3.25", "4.5", "5.99", "6", "6.875", "7.4", "9.9", "11.5", "0"]); n = random.choice([12, 24, 36, 48, 60, 84, 120, 180, 240, 360])
        i_ = F(r) / 100 / 12
        pay = F(p) / n if i_ == 0 else F(p) * i_ * (1 + i_) ** n / ((1 + i_) ** n - 1)
        emit("finance", "finance", {"operation": kind, "principal": str(p), "annual_rate_percent": r, "months": n}, f"A fixed-rate loan of {p} has a nominal annual rate of {r}%, monthly compounding (rate/12 per month), {n} equal monthly payments made at the end of each month. What is the monthly payment, rounded half up to 2 decimals?", fmt(pay, 2), "string_num")
    elif kind == "compound":
        p = random.randint(500, 50000); r = random.choice(["1.5", "2.75", "4", "5", "6.25", "7.5", "8.2"]); m = random.choice([1, 2, 4, 12, 52, 365]); y = random.choice([1, 2, 3, 5, 7, 10, 15, 20, 30])
        fv = F(p) * (1 + F(r) / 100 / m) ** (m * y)
        emit("finance", "finance", {"operation": kind, "principal": str(p), "annual_rate_percent": r, "periods_per_year": m, "years": y}, f"{p} is invested at a nominal annual rate of {r}%, compounded {m} time(s) per year, for {y} years. The rate per period is the annual rate divided by {m}. What is the final value, rounded half up to 2 decimals?", fmt(fv, 2), "string_num")
    elif kind == "percent_change":
        o = round(random.uniform(1, 5000), random.choice([0, 1, 2])); n = round(o * random.uniform(0.3, 2.2), random.choice([0, 1, 2]))
        pc = (F(str(n)) - F(str(o))) / abs(F(str(o))) * 100
        emit("finance", "finance", {"operation": kind, "old_value": str(o), "new_value": str(n)}, f"What is the percentage change from {o} to {n}? Use (new - old) / |old| x 100, rounded half up to 2 decimals.", fmt(pc, 2), "string_num")
    elif kind == "effective_annual_rate":
        r = random.choice(["3", "4.5", "6", "9.99", "12", "18", "24.9"]); m = random.choice([2, 4, 12, 52, 365])
        e = ((1 + F(r) / 100 / m) ** m - 1) * 100
        emit("finance", "finance", {"operation": kind, "annual_rate_percent": r, "periods_per_year": m, "decimals": 4}, f"A nominal annual rate of {r}% is compounded {m} times per year. What is the effective annual rate in percent, rounded half up to 4 decimals?", fmt(e, 4), "string_num")
    elif kind == "remaining_balance":
        p = random.randint(50, 600) * 1000; r = random.choice(["3.5", "4.25", "5.5", "6.75", "8"]); n = random.choice([120, 180, 240, 300, 360]); k = random.randint(6, n - 6)
        i_ = F(r) / 100 / 12
        pay = F(p) * i_ * (1 + i_) ** n / ((1 + i_) ** n - 1)
        bal = F(p) * (1 + i_) ** k - pay * ((1 + i_) ** k - 1) / i_
        emit("finance", "finance", {"operation": kind, "principal": str(p), "annual_rate_percent": r, "months": n, "after_payments": k}, f"A fixed-rate loan of {p} at a nominal annual rate of {r}% (monthly rate = rate/12), {n} monthly payments in arrears, using the exact unrounded payment. What is the outstanding balance immediately after payment number {k}, rounded half up to 2 decimals?", fmt(bal, 2), "string_num")
    else:
        pc = random.choice(["12.5", "7.25", "0.35", "18", "33.3", "145", "2.675"]); b = round(random.uniform(10, 90000), random.choice([0, 1, 2]))
        emit("finance", "finance", {"operation": kind, "percent": pc, "base": str(b)}, f"What is {pc}% of {b}, rounded half up to 2 decimals?", fmt(F(pc) / 100 * F(str(b)), 2), "string_num")

for o in out:
    print(json.dumps(o, ensure_ascii=False))
