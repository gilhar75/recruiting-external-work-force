# ניהול מועמדים - אזרחי כוח אדם טכנולוגיים (SAPUI5)

אפליקציית UI5 לרמ"ד: ראיון, ארבעה ציונים, תעדוף 1-3 והמלצה למועמדי הצעות מחיר בכל מכרז כוח אדם טכנולוגי, וסגירת המכרז ב"סיים".
מסך 1 מאפשר לחפש מועמד לפי ת"ז (או שם) ולראות את כל הגשותיו. מכרז נפתח דרך `#/tender/<מספר מכרז>`.
ברירת המחדל: נתוני Mock בלבד (בדויים). שירות ה-OData (`MBT/ER_TENDER_SRV`) מחובר חלקית, ראה "מצב נוכחי".

מסמכי תכן, החלטות וחוסרים: `docs/README.md` (אינדקס).

## הרצה

```
npm install
npm run build:framework   # פעם אחת (כ-3 דקות): חבילת Framework ל-.devcache/dist
npm run dev               # שרת מהיר על פורט 8100. שינוי בקוד = רענון דפדפן
```

כתובות: מסך 1 `http://localhost:8100/index.html`, מכרז `http://localhost:8100/index.html#/tender/2025-0142`.
`npm start` (`ui5 serve`) איטי ותוקע את הדפדפן, ולכן מומלץ `npm run dev`. `tools/dev-server.js` מגיש את `webapp/` חי ואת ה-Framework מהחבילה, וכולל את endpoints הפקת המסמכים (ראה בהמשך). ברשת סגורה יש להתקין את ספריות UI5 מראש מראי מקומי.
יצירת מסמכי ה-Word: `npm run build:docs` (ראה `docs/README.md`).

## מצב נוכחי: מה אמיתי ומה תחליף פיתוח

| רכיב | היום | נדרש בייצור |
|---|---|---|
| נתוני מכרז, חברות, מועמדים, קבצים | Mock (`model/mockData.json`), או OData עם `ODATA_ENABLED` (קריאה בלבד, ראה `docs/odata-mapping.md`) | שירות OData עם השדות החסרים (`docs/odata-gaps.md`) |
| שמירה | כפתור "שמירה" כותב ל-localStorage (`util/DraftStore.js`). ב-`ODATA_ENABLED` מוצגת הודעה שהשמירה לא מחוברת | `$batch` על TenderCandidate ו-TenderCandRec |
| נעילה ומצב פתיחה (עריכה / תצוגה) | `service/LockService.js`: מדמה את השרת ב-localStorage | פעולה GetOpenMode / ReleaseLock של SAP |
| סיים / בטל מכרז | `service/FinishService.js`: stubs. הסטטוס משתנה במסך בלבד | FinishTender / CancelTender בשרת |
| בדיקת "עבד במשטרה" | נתוני דמו (`personBackground`). `service/HrLookupService.js` אינו מחובר | בדיקה בצד שרת מול PA בעת פתיחת המכרז |
| פרטי המשתמש המחובר | `service/UserService.js`: stub | CurrentUser |
| רשימות קודים (עדיפות, אופן ראיון, סיבת אי-ראיון) | `model/config.js` | CodeValueSet |
| הפקת טופס השמה ומכתבים | שרת הפיתוח (`tools/outputs`) | הפקה בצד שרת (ABAP / Adobe Forms) |

## מבנה תיקיות

```
webapp/
  Component.js, manifest.json, index.html
  model/config.js          דגלים וכללי תהליך (ראה טבלה בהמשך)
  model/mockData.json      נתוני Mock
  util/InterviewLogic.js   ציון סופי, כללי עדיפות, ולידציית "סיים", התקדמות (ללא UI)
  util/DraftStore.js       שמירה מקומית (תחליף), תמונת מצב להזנות שלא נשמרו
  util/Formatter.js
  service/TenderDataService.js   המרת מבנה הנתונים הגולמי למסך
  service/ODataTenderService.js  מתאם ל-OData MBT/ER_TENDER_SRV (טעינה, חיפוש לפי ת"ז/שם)
  service/LockService.js, FinishService.js, UserService.js, HrLookupService.js (תחליפים, ראה טבלה)
  controller/              BaseController, App, TenderCandidates (מסך המכרז), CandidatesById (מסך 1)
  view/                    App, TenderCandidates, CandidatesById, CandidateDialog, ProfileContent,
                           GenerateDocsDialog, HistoryDialog (ProfileDialog אינו בשימוש)
  i18n/i18n.properties
tools/   dev-server.js, outputs/ (הפקת מסמכים), docs/ (יצירת מסמכי Word)
templates/   תבניות טופס ההשמה ומכתב ההמלצה
docs/    מסמכי תכן והחלטות (docs/README.md)
ODATA/   $metadata של השירות
```

## דגלים ב-`model/config.js`

| דגל | ברירת מחדל | משמעות |
|---|---|---|
| `ODATA_ENABLED`, `ODATA_SERVICE_URL` | false, `/sap/opu/odata/MBT/ER_TENDER_SRV/` | מקור הנתונים (Mock או OData). הכתובת יחסית: האפליקציה צריכה לרוץ מאותו שרת SAP, או דרך proxy |
| `FILE_CATEGORY_BY_DOKAR` | ריק | מיפוי Dokar לקטגוריית קובץ. עד שיוגדר, כל קובץ מוצג "מסמך נלווה" |
| `LOCK_ENABLED`, `LOCK_STORAGE_PREFIX`, `LOCK_TTL_MS` | true | בדיקת מצב פתיחה (המימוש המקומי בלבד) |
| `DRAFT_ENABLED`, `DRAFT_STORAGE_PREFIX` | true | השמירה המקומית (תחליף פיתוח) |
| `OUTPUTS_ENABLED` | true | כפתור "הפק מסמכים" (שרת הפיתוח) |
| `LOCKED_TENDER_STATUSES` | D, C | סטטוסים שבהם המסך לקריאה בלבד. ריק = לא הושלם, D = הושלם, C = בוטל |
| `PRIORITY_LEVELS`, `HIGH_PRIORITY_MAX` | 3, 3 | עדיפות 1-3, וכולן "גבוהות" ומחייבות המלצה |
| `SCORE_MIN`, `SCORE_MAX` | 1, 10 | ציון תקף. 0 = לא הוזן |
| `UNIQUE_HIGH_PRIORITY` | true | אין שני מועמדים באותה עדיפות |
| `ALLOW_SAME_CANDIDATE_HIGH_PRIORITY_TWICE` | false | אותה ת"ז לא מתועדפת 1-3 בשתי הצעות |
| `FORMER_POLICE_REQUIRES_ACK` | true | עובד משטרה בעבר בעדיפות 1-3 דורש אישור ניגוד עניינים |
| `NOT_INTERVIEWED_REASONS` | 5 ערכים | סיבות אי-ראיון (קוד ותיאור) |
| `RECOMMENDATION_INTERVIEW_FIELDS` | 7 שדות | שדות מכתב ההמלצה (כולל אופן ראיון כרשימת קודים) |

## כללי "סיים" (`InterviewLogic.validateFinish`)

1. מועמד שלא רואיין (נבחרה סיבה) פטור מציונים וסיכום, ואינו יכול לקבל עדיפות. אחרת: ארבעה ציונים 1-10 וסיכום.
2. עדיפות 1-3: שדות ההמלצה החובה (אופן ראיון, התאמת השכלה, התאמת ניסיון, כללי).
3. עדיפות ייחודית לכל מועמד. אותה ת"ז בכמה הצעות (תרחיש חריג): ראיון מוזן תחת הצעה אחת בלבד, ובשורה האחרת ההזנה נעולה והיא פטורה. אם הוזן בכמה הצעות, "סיים" נחסם.
4. עובד משטרה בעבר בעדיפות 1-3: אישור ניגוד עניינים.
5. מכרז ללא מועמדים אינו ניתן לסיום.

"סיים" כולל שמירה: אחרי ולידציה ואישור ההזנות נשמרות ואז `FinishService.finishTender` (stub; השליחה לממשקים היא חלק ממנו). הסטטוס עובר ל-D והמסך נשאר פתוח בתצוגה בלבד. "בטל מכרז": סטטוס C, תצוגה בלבד.
שמירה היא ביוזמה בלבד (אין שמירה אוטומטית), למעט "סיים" והפקת מסמכים: הפקה (טופס השמה, מכתבים) נעשית ממידע שנשמר בלבד, ולכן שומרת קודם. יציאה עם שינויים שלא נשמרו מציגה אזהרה, וגם יציאה דרך "אחורה" בדפדפן מציעה לחזור למכרז ולהמשיך מאותה נקודה.

## בדיקות

אין בדיקות אוטומטיות. הורץ ב-Edge headless מול `npm run dev`: טעינת שני המסכים, הזנה, ולידציית "סיים", ביטול, נעילה (מצב תצוגה), סינון ומיון, חיפוש לפי ת"ז ושם, ופרופיל מועמד. `InterviewLogic` טהור וניתן לבדיקת QUnit.

## הערות טכניות

- ה-View מגדיר 4 עמודות ציון קבועות. שינוי מספר הפרמטרים מחייב עדכון `config.INTERVIEW_PARAMS` וה-View.
- מזהה שורה (`rowKey`) הוא הצעה + ת"ז, כי אותה ת"ז יכולה להופיע בשתי הצעות באותו מכרז.
- מכרז = משרה אחת. אין מחיר בשום מקום בתהליך: ציון סופי = ממוצע פשוט של 4 הציונים.

## מסמכי פלט: טופס השמה ומכתבי המלצה

מה מופק (תבניות נקיות ב-`templates/`, ללא נתונים אמיתיים, בפורמט ה-OOXML המקורי: RTL, גופנים, טבלאות ו-Content Controls נשמרו):

| קובץ | מקור | פלט |
|---|---|---|
| טופס המלצה לאיוש (`placement-form-<מכרז>.xlsx/.pdf`) | `templates/placement-form.template.xlsx` + `FinishService.buildPlacementFormData` | שורה לכל מועמד (שורת תבנית משוכפלת), "ממוצע השמה משוקלל" (ממוצע פשוט של 4 הציונים, נוסחה חיה), שורות סיכום וחתימה |
| מכתב המלצה (`recommendation-letter-p<עדיפות>-<ת"ז>.docx/.pdf`) | `templates/recommendation-letter.template.docx` + `FinishService.buildRecommendationLetterData` | מכתב לכל מועמד בעדיפות 1-3 שעבר ולידציה (`InterviewLogic.analyze`). מועמדים שדולגו מדווחים עם הסיבה |

עמודות/שורות המחיר שבטופס המקורי (מחיר שעה מבוקש, ציון משוקלל כולל מחיר, מחיר מינימלי למכרז, משקל המחיר) הוסרו מהתבנית: אינן חלק מהתהליך.

הרצה (נתוני Mock בלבד; פלט ל-`.devcache/out/<מכרז>/`):

```
node tools/generate-outputs.js 2025-0142            # xlsx + docx + pdf
node tools/generate-outputs.js 2025-0142 --no-pdf   # בלי PDF
npm run build:templates -- "<letter.docx>" "<form.xlsx>"   # בניית תבניות נקיות מדוגמאות מילואות (רק אם משנים תבנית; הדוגמאות נקראות בלבד)
```

קוד: `tools/outputs/` (מילוי ה-OOXML ב-JSZip: `docx-fill.js`, `xlsx-fill.js`; `pdf.js`; `build-templates.js`). בתבניות כל שדה הוא טוקן `{{...}}` בודד בתוך ה-run המקורי, כך שהעיצוב לא משתנה. טקסט מתחמק ל-XML, שדה אופציונלי ריק נשאר ריק ("תוצאות בחינה" ו"עבודת צוות" ריקים מקבלים "לא רלוונטי", כמו בדוגמה).

**PDF:** נבחר המסלול הנאמן ביותר שזמין: Microsoft Word / Excel באוטומציית COM דרך PowerShell (`ExportAsFixedFormat`, `tools/outputs/office-to-pdf.ps1`), אחרת LibreOffice (`soffice --headless --convert-to pdf`, גם משתנה הסביבה `SOFFICE_PATH`), ואם אין אף אחד: הקבצים xlsx/docx מופקים וההודעה "יצוא PDF אינו זמין" מוצגת. הפקת PDF נמשכת כ-15-20 שניות (הפעלת Word ו-Excel).

**שלב פיתוח בלבד:** ההפקה בקוד הזה היא תחליף פיתוח. בייצור ההפקה תתבצע בצד שרת (ABAP / Adobe Forms או דומה, ליד המערכת הלוגיסטית). נקודות החיבור: `FinishService.generateDocuments` (צד לקוח) ו-`tools/dev-server.js`, שמוסיף שני endpoints (loopback בלבד):

- `POST /api/outputs/<מכרז>/generate` (גוף JSON אופציונלי: `want`, `candidates`, `date`) -> רשימת קבצים, מועמדים שדולגו (עם סיבה), מצב PDF, שגיאות.
- `GET /api/outputs/<מכרז>/<שם קובץ>` -> הורדה (שמות מרשימה לבנה בלבד).

במסך המכרז (גם בקריאה בלבד, ואפשר להסתיר עם `config.OUTPUTS_ENABLED`) כפתור משני "הפק מסמכים" בתחתית המסך: טופס השמה Excel / PDF, מכתבי המלצה Word / PDF, הכל. הוא מפיק קבצים להורדה מתוך הנתונים הנוכחיים במסך (כולל הזנות שטרם נשלחו), אינו שולח דבר, ואינו משנה את "סיים" או את הולידציה שלו. מכתבים מופקים רק למועמדים שעוברים ולידציה, והחלון מציג את אלה שדולגו ולמה.

**סטיות מהתבניות המקוריות:** (1) הוסרו עמודות/שורות המחיר; (2) בטופס: שורת מועמד אחת משוכפלת במקום 5 שורות דוגמה; הדגשת "ערכים ייחודיים" באדום (עיצוב מותנה מהדוגמה) הוסרה; העמודה הנוספת (מספר "1" תועה בעמודה A) הוסרה; עמודות הציונים הורחבו מעט; הדפסה לרוחב ובדף אחד לרוחב (במקור הטבלה נחתכת לשני עמודים ב-PDF); פורמט תאריך מפורש dd/mm/yyyy; (3) הוסרו הגדרות מדפסת, calcChain, נתיב הקובץ המקורי ושמות מחברים; (4) במכתב: שדה "היקף משרה" מוצג "מלאה" ל-100% ואחרת באחוזים; שדה DOCVARIABLE ריק שבשורת ההנדון נשמר כמו במקור; כותרת/כותרת תחתונה לא שונו (כותרת ארגונית).

**נקודות פתוחות (לאוריאל):**
1. שליחת המסמכים בדוא"ל לגורמים הבאים בתהליך: לא מומשה. להחליט אם השליחה תופעל בכפתור ייעודי או אוטומטית בעת שמירה. כל שליחה תדרוש אישור מפורש של המשתמש.
2. מי ממלא פרטי המראיין והקצין המאשר (כרגע המשתמש המחובר מ-`UserService`; דרגה ונייד ריקים עד שיוגדר מקור).
3. רשימת ערכים ל"אופן ביצוע הראיון" (ב-docx זו רשימה נפתחת עם "טלפון"/"אישי").
4. טופס ההשמה כולל שלוש עדיפויות (א', ב', ג') בהערות ובסיכום ההמלצות. התבנית עודכנה (הגרסה הקודמת עם שתי עדיפויות: docs/archive/placement-form.template.2-priorities.xlsx).
