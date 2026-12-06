# תכן טבלאות Z (ZHR_TND_*) - טיוטה

נכתב ע"י סוכן SAP HR על בסיס `process-analysis.md` ומודל האפליקציה. טיוטה לאישור, לא תכן סופי.

כללי: כל הטבלאות client-dependent (MANDT ראשון), Include ZHR_TND_ADMIN (ERDAT, ERZET, ERNAM, AEDAT, AEZET, AENAM), ת"ז = PERID, סכומים CURR עם WAERS, ציונים DEC(4,2). ערכי סטטוס בדומיינים עם Fixed Values.

| טבלה | מפתח | שדות עיקריים |
|---|---|---|
| ZHR_TND_HDR (כותרת מכרז, כולל פרטי המשרה - מכרז = משרה אחת) | TENDER_ID | TITLE, STATUS, MAROM_PKG, HANA_APPR, NAAMA_CLOSED, PKG_RCV_DATE, RAMAD_FIN, RAMAD_FIN_DATE, LOGI_CHG_DATE, REQ_NAME/ROLE/DEPT, MIN_SCORE, SUMMARY_FILE_ID, PROJ_NAME, CLUSTER_ID, LEVEL_ID, ROLE_NAME, SCOPE_PCT, POS_COUNT, LOCATION, POS_TYPE, MANDATORY_REQ, EDU_REQ, EXP_REQ |
| ZHR_TND_CMP (חברה במכרז) | TENDER_ID, COMP_ID | COMP_NAME, QUOTE_NO, BID_FILE_ID (ללא נתוני מחיר) |
| ZHR_TND_APP (מועמדות) | APP_ID (UUID); ייחודי: TENDER_ID+COMP_ID+PERID | VORNA, NACHN, INT_STATUS, NOINT_REASON, INT_METHOD, INT_DATE, INTERVIEWER (שם המשתמש המחובר), SUMMARY, SCORE_PROF/PERS/EXP/IMPR, FINAL_SCORE (ממוצע פשוט), PRIORITY (אופציונלי), RAMAD_REMARK, EDU/EXP_THRESH_TXT/OK, MIN_SCORE_OK, TEST_TEAM_NOTE, FP_ACK, FP_ACK_BY, FP_ACK_AT |
| ZHR_TND_REC (מכתב המלצה, 1:1 ל-APP) | APP_ID | EDU_FIT, EXP_FIT, EXAM_RES, TEAMWORK, REMARKS, GENERAL, INTV_UNAME, APPR_UNAME (שם המשתמש המחובר בזמן ההפקה; שאר פרטי המראיין והקצין נשלפים בזמן ההפקה מ-HR), LETTER_DATE, LETTER_FILE_ID |
| ZHR_TND_FILE (קישור ל-DMS) | FILE_ID (UUID) | TENDER_ID, COMP_ID, APP_ID, PERID, SCOPE (T/C/A), FILE_TYPE, DOKAR, DOKNR, DOKVR, DOKTL, FILE_NAME, MIMETYPE, FILE_SIZE |
| ZHR_TND_BKG (רקע לפי ת"ז) | PERID | VORNA, NACHN, FORMER_POLICE, SRC, HR_PERNR, CHECKED_BY, CHECKED_AT |
| ZHR_TND_SRV (שירות משטרתי קודם) | PERID, SEQNO | BEGDA, ENDDA, UNIT, RANK, NOTE |
| ZHR_TND_LOG (יומן ביקורת, append-only) | LOG_ID (UUID) | TSTMP, UNAME, ACTION, TENDER_ID, APP_ID, PERID, TABNAME, FIELDNAME, OLD_VAL, NEW_VAL, DETAIL |
| ZHR_TND_DRAFT (טיוטה במקום localStorage) | TENDER_ID, UNAME | SCHEMA_VER, PAYLOAD, ETAG, SAVED_AT, EXPIRES_ON |
| ZHR_TND_CFG (אופציונלי) | PARAM | VALUE, DESCR |

היסטוריית מכרזים וראיונות קודמים נגזרת מ-APP לפי אינדקס PERID (CDS View), לא טבלה נפרדת.

## אינדקסים
APP: ייחודי (TENDER_ID, COMP_ID, PERID), משני (PERID), משני (TENDER_ID, PRIORITY). FILE: (TENDER_ID, SCOPE), (APP_ID), (PERID), מפתח DMS. LOG: (TENDER_ID, TSTMP), (PERID, TSTMP).

## הרשאות
- אובייקט ZHR_TND: ACTVT (01/02/03/06/16/43), ZTND_FNC (TNDR, CAND, REC, FILE, OUT, ADMN), ORGEH, ZTND_STAT.
- אובייקט נפרד ZHR_TNDBG לנתונים רגישים (BKG, SRV, LOG).
- DMS: C_DRAD_OBJ, C_DRAW_TCD. חסימת SE16 לקבוצת הטבלאות.

## PB/PA מול Z
מועמדי קבלן חיצוניים אינם עובדים ואינם מועמדי גיוס פנימי: לא ליצור PERNR ולא infotypes. Z נבחר. "עובד משטרה בעבר": קריאה בלבד מ-PA0000/0001/0002 אם הנתון באותה מערכת, עם BKG/SRV כ-cache או הזנה ידנית.

## OData (ZHR_TND_SRV, מפתחות בלבד)
TenderSet, PositionSet, CompanySet, ApplicationSet (+ניווט ל-Recommendation, Files, Background, Appearances), RecommendationSet, FileSet (media stream), BackgroundSet, PoliceServiceSet, CandidateByIdSet (read-only), AppearanceSet (read-only), DraftSet, AuditSet (read-only), ConfigSet. פעולות: ValidateTender, FinishTender, CancelTender, GenerateOutputs. ETag על Application/Recommendation/Draft. הוולידציות מושכפלות בשרת.

## החלטות שהתקבלו (עדכון)
- הציון הסופי הוא ממוצע פשוט בלבד. אין מחיר, משקל מחיר או ציון משוקלל עם מחיר: הוסרו WTD_SCORE, FORMULA_VER, HOURLY_RATE, PRICE_WEIGHT, RATE_CAP, QUAL_WEIGHT, BID_AMT.
- המכרז הוא למשרה אחת: טבלת POS אוחדה לתוך HDR, ו-POS_NO הוסר.
- פרטי המראיין והקצין המאשר הם פרטי הרמ"ד, המשתמש המחובר: לא מוזנים.
- COMP_ID נשמר כערך בטבלאות Z.
- ת"ז מועמד נבדקת מול HR לאיתור תיעוד (ראה docs/open-points.md).

## הנחות ושאלות פתוחות
ראה docs/open-points.md. ההנחות שנותרו: PERID (CHAR13) הוא ה-data element הנכון לת"ז והתאמה ל-PERNR דרך PA0770 (לאמת בלנדסקייפ), וטבלת ה-Z הן client-dependent.
