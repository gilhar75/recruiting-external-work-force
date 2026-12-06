# חוסרים ב-OData (MBT/ER_TENDER_SRV) ביחס לשדות הממשק

מקור: `ODATA/documents_20261201` מול המסכים. שמות ה-Property בסגנון הקיים (PascalCase באנגלית: TenderNumber, CandId, CandName).
עמודת "שדה ABAP" היא השם המקביל בטבלאות ה-Z (ראה `tables-spec-for-developer-v2.docx`).
"עדכון" = המשתמש מזין והשדה נשמר (עבור ישות שכיום לקריאה בלבד). "מחושב" = השרת מחשב בקריאה, לקריאה בלבד.

## 1. TenderHeader (ענף ראשי)

| Property מוצע | שדה ABAP | סוג | עדכון | מקור במסך | הערה |
|---|---|---|---|---|---|
| Status | STATUS | CHAR 1 | שרת | תג הסטטוס בכותרת, מצב תצוגה/עריכה | ריק = לא הושלם, D = הושלם, C = בוטל |
| LastAction | LAST_ACTION | CHAR 10 | שרת | לא מוצג | SAVE / FINISH / CANCEL, הפעולה האחרונה בלבד |
| LastActionBy | LAST_ACTION_BY | CHAR 12 | שרת | לא מוצג | המשתמש בפעולה האחרונה |
| LastActionTime | LAST_ACTION_TIME | Timestamp | שרת | לא מוצג | מועד הפעולה האחרונה |
| PackageReceivedDate | RECEIVED_DATE | DATS | לא | "התקבלה חבילה ממרום" (ריק = X אדום) | |
| LastChangeDate | LAST_CHANGE_DATE | DATS | לא | "שינוי אחרון" | |
| ProjectName | PROJECT_NAME | CHAR | לא | מכתב המלצה, טופס השמה | פרטי המשרה (מכרז = משרה אחת) |
| ClusterName | CLUSTER | CHAR | לא | מכתב המלצה | אשכול |
| LevelName | LEVEL | CHAR | לא | מכתב המלצה | רמה |
| RoleName | ROLE_NAME | CHAR | לא | מכתב המלצה, טופס השמה | שם תפקיד |
| ScopePercent | SCOPE_PCT | DEC 5,2 | לא | מכתב המלצה | היקף משרה (100 = מלאה) |
| Location | LOCATION | CHAR | לא | טופס השמה | מיקום |

ניווט חדש: `HeaderToFilesNav` -> TenderFile (קובץ סיכום המכרז).

## 2. TenderCompany

| Property / ניווט מוצע | סוג | מקור במסך | הערה |
|---|---|---|---|
| CompanyToFilesNav -> TenderFile | ניווט | עמודת "קבצים שצורפו" (קובץ הצעת המחיר) | כיום קבצים רק ברמת מועמד |

אין שדות חסרים בישות עצמה (BidNumber, CompanyName קיימים).

## 3. TenderCandidate

### 3.1 הזנות הרמ"ד (עדכון)

| Property מוצע | שדה ABAP | סוג | מקור במסך | הערה |
|---|---|---|---|---|
| Priority | PRIORITY | NUMC 1 | עמודת "תעדוף", חלון מועמד | 0 = ללא תעדוף, 1-3 |
| ScoreProf | SCORE_PROF | INT 1 | "התאמה מקצועית" | 0 = לא הוזן, 1-10 |
| ScorePers | SCORE_PERS | INT 1 | "התאמה אישית" | כנ"ל |
| ScoreExp | SCORE_EXP | INT 1 | "ניסיון רלוונטי" | כנ"ל |
| ScoreImpr | SCORE_IMPR | INT 1 | "התרשמות כללית" | כנ"ל |
| IntSummary | INT_SUMMARY | STRING | "סיכום ראיון" | חובה ב"סיים" |
| NoIntReason | NOINT_REASON | CHAR 12 | "סיבת אי-ראיון" | ריק = רואיין. קודים: WITHDREW, NO_SHOW, CV_REJECTED, PRIOR_FAILED, OTHER |
| ConflictAck | CONFLICT_ACK | CHAR 1 | תיבת "ניגוד עניינים" | X = אושר. נדרש לעובד משטרה בעבר בעדיפות 1-3 |

### 3.2 נקבעים בשרת (קריאה בלבד)

| Property מוצע | שדה ABAP | סוג | מקור במסך | הערה |
|---|---|---|---|---|
| FinalScore | FINAL_SCORE | DEC 4,2 | "ציון סופי" | ממוצע ארבעת הציונים, 0 אם חסר |
| IntDate | INT_DATE | DATS | "ראיונות קודמים" | תאריך השמירה האחרונה של נתוני הראיון |
| Interviewer | INTERVIEWER | CHAR 12 | "ראיונות קודמים" | המשתמש בשמירה האחרונה |
| ConflictAckBy | CONFLICT_ACK_BY | CHAR 12 | לא מוצג | |
| ConflictAckTime | CONFLICT_ACK_TIME | Timestamp | לא מוצג | |
| ChangedBy | CHANGED_BY | CHAR 12 | לא מוצג | |
| ChangeTime | CHANGE_TIME | Timestamp | לא מוצג | |

### 3.3 מחושבים בקריאה (לקריאה בלבד)

| Property מוצע | מקור הנתון | סוג | מקור במסך | הערה |
|---|---|---|---|---|
| FormerPolice | בדיקת PA לפי CandId בעת הכניסה | CHAR 1 (X) | תג "עבד במשטרה", לשונית רקע | לא נשמר |
| FormerPoliceUnit | PA | CHAR | "פרטי שירות" | יחידה |
| FormerPoliceFromYear | PA | NUMC 4 | "פרטי שירות" | |
| FormerPoliceToYear | PA | NUMC 4 | "פרטי שירות" | |
| PrevTenderCount | ספירת מכרזים אחרים באותו CandId | INT | תג "מכרזים קודמים (n)", לשונית רקע | |
| PrevInterviewCount | ספירת ראיונות עם תוכן במכרזים אחרים | INT | כפתור "ראיונות קודמים" | |

הערה: "חברות אחרות שהגישו את אותו מועמד" נגזר בצד הלקוח מאותו מכרז, ולא נדרש שדה.
חיפוש לפי שם (מסך 1) משתמש ב-`substringof` על CandName ב-TenderCandidateSet, ולכן הסינון חייב להיות פעיל (כולל עברית).
ראיונות קודמים (מסך 1 ולשונית רקע) נטענים בשאילתה על TenderCandidateSet לפי CandId, ולכן מספיק ש-3.1 ו-3.2 קיימים בישות והסינון לפי CandId פעיל. אם הסינון נחסם, נדרש ניווט `CandidateToHistoryNav` עם TenderNumber, BidNumber, IntDate, Interviewer, FinalScore, Priority, IntSummary.

ניווט חדש: `CandidateToRecNav` -> TenderCandRec (1:1).

## 4. TenderCandRec (ישות חדשה, פרטי מכתב המלצה, 1:1 למועמד, עדכון)

מפתח: TenderNumber, BidNumber, CandId. נוצרת כשהמועמד בעדיפות 1-3.

| Property מוצע | שדה ABAP | סוג | מקור במסך (לשונית "המלצה") | חובה בעדיפות 1-3 |
|---|---|---|---|---|
| IntMethod | INT_METHOD | CHAR 1 | אופן ביצוע הראיון (1 אישי, 2 טלפוני, 3 וידאו) | כן |
| EduFit | EDU_FIT | STRING | התרשמות - התאמת השכלה לדרישת המכרז | כן |
| ExpFit | EXP_FIT | STRING | התרשמות - התאמת ניסיון לדרישות המכרז | כן |
| ExamRes | EXAM_RES | STRING | התרשמות - תוצאות בחינה (אם רלוונטי) | לא |
| Teamwork | TEAMWORK | STRING | התרשמות - עבודת צוות (אם רלוונטי) | לא |
| Remarks | REMARKS | STRING | הערות | לא |
| General | GENERAL | STRING | כללי | כן |
| ChangedBy, ChangeTime | CHANGED_BY, CHANGE_TIME | CHAR 12, Timestamp | לא מוצג | שרת |

## 5. קבצים

| ישות / Property מוצע | סוג | הערה |
|---|---|---|
| TenderFile (ישות חדשה) | ישות | קבצים ברמת מכרז (סיכום) והצעה (הצעת מחיר). מפתח: TenderNumber, BidNumber (ריק לקובץ ברמת מכרז), DocumentName, DocumentType. אותם שדות כמו TenderCandFile: DocumentName, DocumentType, Dokar, Doknr, Dokvr, Doktl. כולל זרם מדיה (כמו CandidateFileStreamData) |
| TenderCandFile.FileCategory | CHAR 12 | קטגוריית הקובץ: CV, EDUCATION, SUPPORTING, BID, SUMMARY. השרת נגזר מ-Dokar (או שיימסרו ערכי Dokar למיפוי בלקוח). קובע אייקון ותווית במסך |

## 6. פעולות (Function Imports) וישויות עזר

| שם מוצע | קלט | פלט | מקור במסך | הערה |
|---|---|---|---|---|
| GetOpenMode | TenderNumber | Mode (EDIT / DISPLAY), Message | פתיחת המכרז, הודעת מצב תצוגה | SAP מנהל את הנעילה. ההודעה מוצגת כפי שהתקבלה |
| ReleaseLock | TenderNumber | - | יציאה מהמסך | |
| FinishTender | TenderNumber | Success, Messages | כפתור "סיים" | הלקוח שומר ואז קורא. השרת בודק נתונים שמורים בלבד, חוזר על הוולידציות, קובע Status = D, LastAction = FINISH, שולח לממשקים (חלק מהסיום). אין פתיחה מחדש |
| CancelTender | TenderNumber | Success | כפתור "בטל מכרז" | Status = C |
| (שמירה) | שורות TenderCandidate ו-TenderCandRec שהשתנו | הודעות | כפתור "שמירה" | $batch עם changeset של עדכונים על שתי הישויות. השרת בודק נעילה, מחשב FinalScore, קובע שדות ביקורת ו-LastAction = SAVE |
| CodeValueSet (ישות) | ListName | Code, Text | רשימות בחירה | ListName: PRIORITY, INT_METHOD, NOINT_REASON, FILE_CATEGORY, TENDER_STATUS |
| CurrentUser (ישות) | - | UserName, FullName, RoleName, DeptName, Rank, Phone | מכתב המלצה וטופס השמה (מראיין וקצין מאשר) | המשתמש המחובר |
| GenerateOutputs (אופציונלי) | TenderNumber, Want | קובץ (זרם) | "הפק מסמכים" | טופס השמה ומכתבי המלצה, מנתונים שמורים בלבד (הלקוח שומר לפני). בייצור בצד שרת |

## סיכום כמותי

| ענף | שדות חסרים | ישויות / ניווטים חדשים |
|---|---|---|
| TenderHeader | 12 | ניווט לקבצים |
| TenderCompany | 0 | ניווט לקבצים |
| TenderCandidate | 21 (8 הזנות, 7 שרת, 6 מחושבים) | ניווט להמלצה |
| TenderCandRec | 9 | ישות חדשה |
| קבצים | 1 (FileCategory) | ישות TenderFile |
| פעולות ועזר | - | 4 פעולות, CodeValueSet, CurrentUser, (GenerateOutputs) |
