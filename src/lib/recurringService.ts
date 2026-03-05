import { collection, query, where, getDocs, writeBatch, doc } from 'firebase/firestore';
import { db } from './firebase';
import { RecurringTransaction } from '../types';
import { addDays, addWeeks, addMonths, addYears, format, isBefore, isEqual, parseISO } from 'date-fns';

export const processRecurringTransactions = async (userId: string) => {
  if (!db) return;
  
  try {
    const q = query(collection(db, 'recurring_transactions'), where('userId', '==', userId));
    const snapshot = await getDocs(q);
    
    if (snapshot.empty) return;

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const today = parseISO(todayStr);
    
    const batch = writeBatch(db);
    let hasUpdates = false;

    snapshot.forEach((docSnap) => {
      const rt = { id: docSnap.id, ...docSnap.data() } as RecurringTransaction;
      let nextDateStr = rt.nextDate;
      let nextDate = parseISO(nextDateStr);
      
      let generatedCount = 0;
      let updatedNextDate = nextDate;
      
      while (isBefore(updatedNextDate, today) || isEqual(updatedNextDate, today)) {
        // Generate transaction
        const newTxRef = doc(collection(db, 'transactions'));
        batch.set(newTxRef, {
          userId: rt.userId,
          amount: rt.amount,
          type: rt.type,
          category: rt.category,
          description: rt.description,
          date: format(updatedNextDate, 'yyyy-MM-dd'),
          createdAt: Date.now(),
          isRecurring: true,
          recurringId: rt.id
        });
        
        // Calculate next date
        if (rt.frequency === 'daily') updatedNextDate = addDays(updatedNextDate, 1);
        else if (rt.frequency === 'weekly') updatedNextDate = addWeeks(updatedNextDate, 1);
        else if (rt.frequency === 'monthly') updatedNextDate = addMonths(updatedNextDate, 1);
        else if (rt.frequency === 'yearly') updatedNextDate = addYears(updatedNextDate, 1);
        else break; // fallback
        
        generatedCount++;
        hasUpdates = true;
        
        // Safety limit to prevent infinite loops if something goes wrong
        if (generatedCount > 365) break; 
      }
      
      if (generatedCount > 0) {
        const rtRef = doc(db, 'recurring_transactions', rt.id);
        batch.update(rtRef, { nextDate: format(updatedNextDate, 'yyyy-MM-dd') });
      }
    });
    
    if (hasUpdates) {
      await batch.commit();
    }
  } catch (error) {
    console.error("Error processing recurring transactions:", error);
  }
};
