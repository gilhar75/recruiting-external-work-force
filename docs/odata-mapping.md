# מיפוי OData (MBT/ER_TENDER_SRV) למבנה המסך

מקור: `ODATA/documents_20261201` ($metadata, OData V2). המתאם: `webapp/service/ODataTenderService.js`.
הפעלה: `config.ODATA_ENABLED = true` (ברירת מחדל false = Mock). הכתובת: `config.ODATA_SERVICE_URL`.

## מה השירות מכיל
5 ישויות, כולן לקריאה בלבד (creatable / updatable / deletable = false). אין Function Imports.

| ישות | שדות |
|---|---|
| TenderHeader | TenderNumber (מפתח), Name |
| TenderCompany | TenderNumber, BidNumber (מפתחות), CompanyName |
| TenderCandidate | TenderNumber, BidNumber, CandId (מפתחות), CandName |
| TenderCandFile | TenderNumber, BidNumber, CandId, DocumentName, DocumentType (מפתחות), ContentBase64, Dokar, Doknr, Dokvr, Doktl |
| CandidateFileStreamData (מדיה) | אותם מפתחות כמו TenderCandFile, Dokar, Doknr, Dokvr, Doktl |

ניווט: TenderHeader -> HeaderToCompanyNav -> CompanyToCandidatesNav -> CandidateToFilesNav.

## מה שויך

| OData | מבנה המסך |
|---|---|
| TenderHeader.TenderNumber | tender.tenderId |
| TenderHeader.Name | tender.title |
| TenderCompany.BidNumber | company.companyId |
| TenderCompany.CompanyName | company.name |
| TenderCandidate.CandId | candidate.idNumber |
| TenderCandidate.CandName | candidate.fullName |
| TenderCandFile.DocumentName | file.fileName |
| TenderCandFile.Doknr | file.dmsDocId |
| TenderCandFile.Dokar, Doknr, Dokvr, Doktl, DocumentType | file.dms (נשמרים, לא מוצגים) |
| CandidateFileStreamData (מפתחות הקובץ) | file.streamUrl: כפתור "פתח קובץ" פותח את `.../CandidateFileStreamDataSet(...)/$value` בלשונית חדשה |

אופן הקריאה: קריאה אחת עם `$expand=HeaderToCompanyNav/CompanyToCandidatesNav`, ואחריה קריאה לכל מועמד לקבצים (`CandidateToFilesNav`) עם `$select` בלי ContentBase64. הקבצים לא נקראים ב-expand כי ContentBase64 כבד, ואי אפשר לסנן את TenderCandFileSet לפי מכרז (השדות מסומנים filterable=false).

## שדות שאין להם מקור ב-OData

### שדות שהמסך מציג וצריך לקרוא (מקבלים ערך ברירת מחדל)
| שדה במסך | ברירת מחדל | הערה |
|---|---|---|
| tender.status | OPEN | אין סטטוס מכרז (לא הושלם / הושלם / בוטל) |
| existingSystem.ramadFinished | false | חיווי "הרמ"ד סיים" |
| existingSystem.packageReceivedFromMarom, packageReceivedDate | false, ריק | מוצג בכותרת (סימון X אדום) |
| existingSystem.lastChangeDate | ריק | "שינוי אחרון" |
| tender.summaryFile | ריק | אין קובץ סיכום ברמת מכרז |
| company.bidFile | ריק | אין קובץ הצעת מחיר ברמת חברה (קבצים קיימים רק ברמת מועמד) |
| positionDetails (פרויקט, אשכול, רמה, שם תפקיד, היקף, מספר משרות, מיקום) | ריק | נדרשים למכתב ההמלצה ולטופס ההשמה |
| סוג קובץ (CV / EDUCATION / SUPPORTING / BID) | SUPPORTING | ב-OData רק DocumentType (קוד של 4 תווים, נראה כפורמט) ו-Dokar. המיפוי ב-`config.FILE_CATEGORY_BY_DOKAR`, ריק עד שיוגדרו ערכי Dokar |
| חיווי "עבד במשטרה" ופרטי שירות | לא | בדיקת HR (PA) לפי ת"ז, אין ב-OData |
| מכרזים קודמים, ראיונות קודמים | 0 | נדרשת שאילתה על TenderCandidate לפי CandId במכרזים אחרים, או שירות נפרד |

### שדות הזנה של הרמ"ד (אין ישות לשמירה)
priority, SCORE_PROF / PERS / EXP / IMPR, FINAL_SCORE, INT_SUMMARY, NOINT_REASON, CONFLICT_ACK, שדות ההמלצה (INT_METHOD, EDU_FIT, EXP_FIT, EXAM_RES, TEAMWORK, REMARKS, GENERAL), INT_DATE, INTERVIEWER.
כל ה-EntitySets לקריאה בלבד, ולכן אי אפשר לטעון ערכים שנשמרו קודם ואי אפשר לשמור. השמירה בפועל ממשיכה להיות תחליף הפיתוח (DraftStore, localStorage).

### פעולות שהמסך צריך ואינן בשירות
GetOpenMode / ReleaseLock (נעילה), SaveTender, FinishTender, CancelTender, ValueHelp (קודים ותיאורים), נתוני המשתמש המחובר (שם, תפקיד, אגף, דרגה, נייד: כרגע stub).

### מסך 1 (חיפוש לפי ת"ז)
עדיין עובד על ה-Mock. חיפוש מועמד בכל המכרזים דורש שאילתה על TenderCandidateSet לפי CandId, וזו לא ממומשת.

## שדות ב-OData שהמסך לא משתמש בהם
- ContentBase64: לא נקרא (תוכן הקובץ נפתח דרך זרם המדיה).
- Dokvr, Doktl, DocumentType: נשמרים ב-file.dms ואינם מוצגים.

## מגבלות ידועות
- ההרצה מול שירות אמיתי לא נבדקה. המיפוי נבדק מול תשובות לדוגמה שנבנו לפי ה-$metadata (בדפדפן, עם מקור נתונים מוחלף).
- הכתובת יחסית (`/sap/opu/odata/...`): האפליקציה צריכה לרוץ מאותו שרת SAP, או דרך proxy בפיתוח.
