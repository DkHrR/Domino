# Domino Translation Review Guide

Thank you for reviewing the Hindi (`hi`) and Marathi (`mr`) strings in `docs/translation_review.csv`.

## What to check for each row
1. **Meaning matches the English:** Verify that `current_translation` conveys the same facts, placeholders (`{accountsTotal}`, `{accountsFallen}`, `{sampleApps}`, `{humanFixes}`, `{appName}`), and conditions as the `english` column without adding or dropping meaning.
2. **Reads naturally:** Make sure the wording sounds natural, respectful, and easy to understand for everyday smartphone users and teachers.
3. **Never states a verdict of "safe" or "at risk":** Domino is a teaching model, not a scan of real accounts. Translations must **never** tell a person or account that they are "safe" (सुरक्षित / सुरक्षित आहेत as a positive guarantee) or "at risk" as a verdict—even when zero paths are found, the text must state that this does **not** mean accounts are safe.

## How to fill the CSV
Open `docs/translation_review.csv` (saved as UTF-8 with BOM so Excel renders Devanagari correctly) and fill in the last two columns:
- `reviewer_correction`: Leave blank if `current_translation` is good as-is; otherwise write your suggested replacement text (preserving any `{...}` placeholders).
- `approved`: Enter `yes` if `current_translation` is approved, or `no` (with a `reviewer_correction`) if it needs changes.
