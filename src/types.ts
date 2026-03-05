export type TransactionType = 'income' | 'expense';
export type RecurringFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Budget {
  id: string;
  userId: string;
  category: string;
  amount: number;
}

export interface Transaction {
  id: string;
  userId: string;
  amount: number;
  type: TransactionType;
  category: string;
  description: string;
  date: string; // ISO string
  createdAt: number;
  isRecurring?: boolean;
  recurringId?: string;
}

export interface RecurringTransaction {
  id: string;
  userId: string;
  amount: number;
  type: TransactionType;
  category: string;
  description: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextDate: string;
  createdAt: number;
}
