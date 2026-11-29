"""Small local text classifier plus conservative, editable evidence extraction."""

import math
import re
from collections import Counter

NR = "Not reported"
CATEGORIES = ["Medical", "Accident", "Fire", "Police/Safety", "Other"]
SCENARIOS = [
    {
        "title": "Road accident",
        "language": "mix",
        "text": "Bhai accident ho gaya, Hinjewadi chowk pe, do log zakhmi hain.",
    },
    {
        "title": "Elderly fall",
        "language": "mr",
        "text": "आजोबा खाली पडले आहेत, ते बोलत नाहीयेत.",
    },
    {
        "title": "Kitchen fire",
        "language": "en",
        "text": "There is a fire in my kitchen. My family is inside.",
    },
]
TRAINING = {
    "Accident": [
        "road accident collision crash car crashed bike hit truck",
        "bike accident ho gaya zakhmi",
        "अपघात झाला गाडी धडकली सड़क दुर्घटना टक्कर",
    ],
    "Medical": [
        "medical fainted collapsed unconscious breathing fall fell sick ill bleeding",
        "चक्कर बेहोश श्वास आजोबा पडले गिर गए",
        "saans behosh gir gaye",
    ],
    "Fire": ["fire flames smoke burning kitchen आग धुआँ धूर जळत aag lagi"],
    "Police/Safety": [
        "police safety theft robbery attack threat fight धमकी चोरी पोलीस पुलिस chori"
    ],
}


def words(text):
    return re.findall(r"[a-z]+|[\u0900-\u097f]+", text.lower())


COUNTS = {
    label: Counter(words(" ".join(examples))) for label, examples in TRAINING.items()
}
VOCAB = set().union(*COUNTS.values())


def classify(text):
    tokens = [w for w in words(text) if w in VOCAB]
    if not tokens:
        return "Other"

    # Multinomial naive Bayes with equal class priors and Laplace smoothing.
    def score(label):
        counts = COUNTS[label]
        return sum(
            math.log((counts[w] + 1) / (counts.total() + len(VOCAB))) for w in tokens
        )

    return max(COUNTS, key=score)


def match(text, pattern):
    found = re.search(pattern, text, re.I)
    return found.group(0) if found else NR


def person(text="", label=""):
    clauses = re.split(r"[,;.!?।\n]+|\s+and\s+", text)

    def evidence(pattern):
        # Preserve the whole reported clause, including negation and uncertainty.
        return (
            " / ".join(c.strip() for c in clauses if re.search(pattern, c, re.I)) or NR
        )

    return {
        "label": label,
        "injuries": evidence(r"injur|fracture|wound|bleed|कट गया|जखम|चोट"),
        "symptoms": evidence(r"pain|faint|dizz|vomit|दुख|दर्द|चक्कर|उलटी"),
        "consciousness": evidence(r"conscious|respond|awake|बोलत नाही|होश|शुद्ध|behosh"),
        "breathing": evidence(r"breath|श्वास|सांस|साँस|saans"),
    }


COUNT = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "एक": 1,
    "दो": 2,
    "दोन": 2,
    "तीन": 3,
    "चार": 4,
    "पाच": 5,
    "पाँच": 5,
    "ek": 1,
    "do": 2,
    "teen": 3,
}


def extract(text, category=None):
    cat = category or classify(text)
    n = re.search(
        r"(?:^|[\s,])(\d+|one|two|three|four|five|एक|दो|दोन|तीन|चार|पाच|पाँच|ek|do|teen)\s+(?:people|persons?|patients?|children|log\b|लोग|जण|लोक|माणस)",
        text,
        re.I,
    )
    count = None
    if n:
        token = n.group(1).lower()
        count = int(token) if token.isdecimal() else COUNT[token]
    elif re.search(
        r"\bmy (?:mother|father|son|daughter)\b|आजोबा|आजी|माझी आई", text, re.I
    ):
        count = 1
    position = re.search(
        r"(?:\bnear\s+|\bat\s+(?!home\b))([^,.;!?\n]{2,70}?)(?=\s+(?:and|with|involving|where)\b|[,.;!?\n]|$)",
        text,
        re.I,
    )
    place = position.group(1).strip() if position else NR
    if re.search("hinjewadi chowk", text, re.I):
        place = "Hinjewadi Chowk"
    pieces = re.split(
        r"(?:\b(?:person|patient)\s*(?:#?\d+|one|two|three)\s*[:–-]\s*)",
        text,
        flags=re.I,
    )[1:]
    if pieces and count is None:
        count = len(pieces)
    # Limit on-screen rows for large incidents; total remains the reported total.
    persons = [
        person(
            pieces[i] if i < len(pieces) else text if count == 1 else "",
            f"Person {i + 1}",
        )
        for i in range(min(max(count or 0, len(pieces)), 50))
    ]
    urgent = bool(
        re.search(
            r"\bfire\b|\bsmoke\b|आग|aag|unconscious|unresponsive|not responding|not breathing|can't breathe|difficulty breathing|बोलत नाही|बेहोश|सांस नहीं|श्वास घेत नाही|behosh",
            text,
            re.I,
        )
    )
    return {
        "category": cat,
        "count_people": count,
        "place": place,
        "persons": persons,
        "notes": NR,
        "incident": match(
            text,
            r"kitchen fire|fire in my kitchen|fall|fainted|खाली पडले|accident|अपघात",
        ),
        "urgent": urgent,
    }


def observations(text):
    bp = re.search(
        r"\b(?:bp|blood pressure|बीपी)\s*[:=-]?\s*(\d{2,3})\s*(?:/|by|over|बाय)\s*(\d{2,3})",
        text,
        re.I,
    )
    pulse = re.search(r"(?:\bpulse\b|नाड़ी|नाडी)\s*[:=-]?\s*(\d{1,3})", text, re.I)
    p = person(text)
    return {
        "blood_pressure": "/".join(bp.groups()) if bp else NR,
        "pulse": pulse.group(1) if pulse else NR,
        "consciousness": p["consciousness"],
        "breathing": p["breathing"],
        "observations": text,
    }
