"""Nettoie un commentaire Giscus publié en répondant à l'e-mail de notification GitHub.

Quand un lecteur répond à l'e-mail au lieu d'écrire sur le site, GitHub publie
parfois tout le message : la réponse citée et les liens de notification
(« Reply to this email directly », désabonnement...). GitHub coupe mal les
en-têtes de citation en français (« De : … Envoyé : … », « Le … a écrit : »).

Usage : le texte du commentaire arrive sur l'entrée standard. Le script écrit le
texte nettoyé sur la sortie standard, ou rien s'il n'y a rien à nettoyer.
"""

from __future__ import annotations

import re
import sys

# Présents seulement dans un e-mail de notification GitHub : sans eux, on ne touche à rien.
MARQUEURS_EMAIL = (
    "Reply to this email directly",
    "notifications/unsubscribe-auth",
    "You are receiving this because",
)

# Début de la partie citée, quel que soit le logiciel de messagerie.
DEBUTS_CITATION = [
    # Gmail, Apple Mail... : « Le jeu. 15 oct. 2026, 09:15, X a écrit : » (parfois sur deux lignes)
    re.compile(r"^(Le|On) [^\n]*(\n[^\n]*)?(a écrit|wrote)\s*:\s*$", re.M),
    # Outlook : « De : … » suivi d'« Envoyé : » ou « Sent: » dans les lignes d'après
    re.compile(r"^\**(De|From)\s?:[^\n]*\n(?:[^\n]*\n){0,3}?\**(Envoyé|Sent|Date)\s?:", re.M),
    re.compile(r"^-{2,}\s*(Original Message|Message d'origine)\s*-{2,}", re.M | re.I),
    re.compile(r"^_{10,}\s*$", re.M),
    # Pied de l'e-mail GitHub, si la citation n'a pas d'en-tête reconnu
    re.compile(r"^[—-]+\s*\n\s*Reply to this email directly", re.M),
    re.compile(r"Reply to this email directly", re.M),
]

PUCE = re.compile(r"^\s*([-*+>]|\d+[.)])\s")


def recolle(paragraphe: str) -> str:
    """Recolle les lignes coupées à ~72 caractères par le logiciel de messagerie."""
    lignes = paragraphe.split("\n")
    if len(lignes) < 2 or any(PUCE.match(l) for l in lignes):
        return paragraphe
    if all(60 <= len(l) <= 80 for l in lignes[:-1]):
        return " ".join(l.strip() for l in lignes)
    return paragraphe


def nettoie(texte: str) -> str | None:
    if not any(m in texte for m in MARQUEURS_EMAIL):
        return None
    coupe = len(texte)
    for motif in DEBUTS_CITATION:
        trouve = motif.search(texte)
        if trouve:
            coupe = min(coupe, trouve.start())
    garde = texte[:coupe].replace("\r\n", "\n")
    # Lignes faites seulement d'espaces (y compris insécables) = lignes vides
    lignes = [l.rstrip() if l.strip() else "" for l in garde.split("\n")]
    paragraphes = [p.strip("\n") for p in re.split(r"\n{2,}", "\n".join(lignes))]
    paragraphes = [recolle(p) for p in paragraphes if p.strip()]
    propre = "\n\n".join(paragraphes).strip()
    if len(propre) < 2 or propre == texte.strip():
        return None
    return propre


if __name__ == "__main__":
    resultat = nettoie(sys.stdin.read())
    if resultat:
        sys.stdout.write(resultat + "\n")
