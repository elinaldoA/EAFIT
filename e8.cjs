const fs=require('fs');
process.chdir('c:/xampp/htdocs/EAFIT');
function edit(f,a,b){let s=fs.readFileSync(f,'utf8');const crlf=s.includes('\r\n');s=s.replace(/\r\n/g,'\n');if(!s.includes(a))throw new Error('anchor '+f+': '+a.slice(0,60));s=s.replace(a,()=>b);if(crlf)s=s.replace(/\n/g,'\r\n');fs.writeFileSync(f,s);}
const S='supabase/functions/send-reminders/index.ts';
edit(S,"const WATER_REMINDER_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];\n","");
edit(S,"    if (WATER_REMINDER_TIMES.includes(time) && isNotifyEnabled(meta, 'notifyWater')) {","    if (WATER_REMINDER_TIMES.includes(time) && isNotifyEnabled(meta, 'notifyWater')) {");
edit(S,"      if (currentMl < goalMl) {\n        payloads.push({ ...waterText(","      if (shouldRemindWater(time, currentMl, goalMl, readWaterPrefs(meta))) {\n        payloads.push({ ...waterText(");
// import
let s=fs.readFileSync(S,'utf8');
const m=s.match(/import [^\n]*reminderTexts[^\n]*\n/);
if(!m) throw new Error('import reminderTexts not found');
s=s.replace(m[0],()=>m[0]+"import { WATER_REMINDER_TIMES, readWaterPrefs, shouldRemindWater } from '../_shared/waterReminders.ts';"+(s.includes('\r\n')?'\r\n':'\n'));
fs.writeFileSync(S,s);
// navegador
const R='app-react/src/components/ReminderScheduler.jsx';
edit(R,"const WATER_REMINDER_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];\n","");
edit(R,"import { t } from '../lib/i18n';\n","import { t } from '../lib/i18n';\nimport { WATER_REMINDER_TIMES, readWaterPrefs, shouldRemindWater, waterTimesFor, trainedOn, effectiveWaterGoalMl } from '../lib/waterPlus';\n");
edit(R,"        const goalMl = getWaterGoalLiters(user) * 1000;\n        const currentMl = parseInt(localStorage.getItem(waterStorageKey()), 10) || 0;\n        if (currentMl < goalMl) {","        const prefs = readWaterPrefs(user?.user_metadata);\n        const goalMl = effectiveWaterGoalMl(getWaterGoalLiters(user) * 1000, prefs, trainedOn(todayDate()));\n        const currentMl = parseInt(localStorage.getItem(waterStorageKey()), 10) || 0;\n        if (shouldRemindWater(current, currentMl, goalMl, prefs)) {");
edit(R,"  const waterOn = isNotifyEnabled(user?.user_metadata, 'notifyWater');\n","  const waterOn = isNotifyEnabled(user?.user_metadata, 'notifyWater');\n  const waterFrom = user?.user_metadata?.waterFrom;\n  const waterTo = user?.user_metadata?.waterTo;\n");
edit(R,"      else await scheduleNativeWaterReminders();\n    })().catch(err => console.error('lembretes no app:', err));\n  }, [userId, waterOn]);","      else await scheduleNativeWaterReminders(waterTimesFor(readWaterPrefs({ waterFrom, waterTo })));\n    })().catch(err => console.error('lembretes no app:', err));\n  }, [userId, waterOn, waterFrom, waterTo]);");
// nativo
const N='app-react/src/lib/nativeReminders.js';
edit(N,"export async function scheduleNativeWaterReminders() {\n  await cancelNativeWaterReminders();\n  const notifications = WATER_TIMES.map((time, i) => {","export async function scheduleNativeWaterReminders(times = WATER_TIMES) {\n  await cancelNativeWaterReminders();\n  const notifications = times.map((time) => {\n    const i = WATER_TIMES.indexOf(time);");
// finalizar treino
edit('app-react/src/hooks/useFinishWorkout.js',"import { saveWorkoutKcal } from '../lib/nutritionGoals';","import { saveWorkoutKcal } from '../lib/nutritionGoals';\nimport { markTrained } from '../lib/waterPlus';");
edit('app-react/src/hooks/useFinishWorkout.js',"    if (summary.kcal) saveWorkoutKcal(todayDate(), summary.kcal);","    if (summary.kcal) saveWorkoutKcal(todayDate(), summary.kcal);\n    markTrained(todayDate()); // a Hidratação soma um extra à meta do dia de treino\n");
