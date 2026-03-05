import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { Transaction, RecurringFrequency, Budget } from '../types';
import { processRecurringTransactions } from '../lib/recurringService';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Wallet, 
  TrendingUp, 
  TrendingDown, 
  Plus, 
  LogOut, 
  Trash2,
  PieChart as PieChartIcon,
  Activity,
  Repeat,
  Pencil,
  X,
  Search,
  Filter,
  Target,
  Download
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { format } from 'date-fns';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';

const CATEGORIES = [
  'Food & Dining',
  'Shopping',
  'Housing',
  'Transportation',
  'Entertainment',
  'Health & Fitness',
  'Personal Care',
  'Education',
  'Salary',
  'Investments',
  'Other'
];

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

export default function Dashboard() {
  const { currentUser } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [loading, setLoading] = useState(true);

  // Form state
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [frequency, setFrequency] = useState<RecurringFrequency>('none');
  const [editingId, setEditingId] = useState<string | null>(null);

  // Filters
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterStartDate, setFilterStartDate] = useState(format(firstDay, 'yyyy-MM-dd'));
  const [filterEndDate, setFilterEndDate] = useState(format(lastDay, 'yyyy-MM-dd'));

  // Budgets
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [isSettingBudget, setIsSettingBudget] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState(CATEGORIES[0]);
  const [budgetAmount, setBudgetAmount] = useState('');

  useEffect(() => {
    if (!currentUser || !db) {
      setLoading(false);
      return;
    }

    // Process any pending recurring transactions
    processRecurringTransactions(currentUser.uid);

    const q = query(
      collection(db, 'transactions'),
      where('userId', '==', currentUser.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const txs: Transaction[] = [];
      snapshot.forEach((doc) => {
        txs.push({ id: doc.id, ...doc.data() } as Transaction);
      });
      
      // Sort in memory to avoid requiring a Firestore composite index
      txs.sort((a, b) => {
        if (b.date !== a.date) {
          return new Date(b.date).getTime() - new Date(a.date).getTime();
        }
        return b.createdAt - a.createdAt;
      });
      
      setTransactions(txs);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching transactions:", error);
      setLoading(false);
    });

    const bq = query(
      collection(db, 'budgets'),
      where('userId', '==', currentUser.uid)
    );

    const unsubscribeBudgets = onSnapshot(bq, (snapshot) => {
      const bgs: Budget[] = [];
      snapshot.forEach((doc) => {
        bgs.push({ id: doc.id, ...doc.data() } as Budget);
      });
      setBudgets(bgs);
    });

    return () => {
      unsubscribe();
      unsubscribeBudgets();
    };
  }, [currentUser]);

  const handleLogout = async () => {
    if (auth) await signOut(auth);
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !db) return;

    try {
      if (editingId) {
        await updateDoc(doc(db, 'transactions', editingId), {
          amount: parseFloat(amount),
          type,
          category,
          description,
          date,
        });
        setEditingId(null);
      } else {
        if (frequency === 'none') {
          await addDoc(collection(db, 'transactions'), {
            userId: currentUser.uid,
            amount: parseFloat(amount),
            type,
            category,
            description,
            date,
            createdAt: Date.now()
          });
        } else {
          await addDoc(collection(db, 'recurring_transactions'), {
            userId: currentUser.uid,
            amount: parseFloat(amount),
            type,
            category,
            description,
            frequency,
            startDate: date,
            nextDate: date,
            createdAt: Date.now()
          });
          // Process immediately to generate the first occurrence if applicable
          await processRecurringTransactions(currentUser.uid);
        }
      }
      
      setIsAdding(false);
      setAmount('');
      setDescription('');
      setDate(new Date().toISOString().split('T')[0]);
      setFrequency('none');
    } catch (error) {
      console.error('Error adding/updating document: ', error);
    }
  };

  const handleEdit = (t: Transaction) => {
    setEditingId(t.id);
    setAmount(t.amount.toString());
    setType(t.type);
    setCategory(t.category);
    setDescription(t.description);
    setDate(t.date);
    setFrequency('none');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setAmount('');
    setDescription('');
    setDate(new Date().toISOString().split('T')[0]);
    setFrequency('none');
  };

  const handleDelete = async (id: string) => {
    if (!db) return;
    try {
      await deleteDoc(doc(db, 'transactions', id));
    } catch (error) {
      console.error('Error deleting document: ', error);
    }
  };

  const handleSetBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !db) return;

    try {
      const existingBudget = budgets.find(b => b.category === budgetCategory);
      
      if (existingBudget) {
        await updateDoc(doc(db, 'budgets', existingBudget.id), {
          amount: parseFloat(budgetAmount)
        });
      } else {
        await addDoc(collection(db, 'budgets'), {
          userId: currentUser.uid,
          category: budgetCategory,
          amount: parseFloat(budgetAmount)
        });
      }
      
      setIsSettingBudget(false);
      setBudgetAmount('');
    } catch (error) {
      console.error('Error setting budget: ', error);
    }
  };

  const handleDeleteBudget = async (id: string) => {
    if (!db) return;
    try {
      await deleteDoc(doc(db, 'budgets', id));
    } catch (error) {
      console.error('Error deleting budget: ', error);
    }
  };

  const handleExportCSV = () => {
    const headers = ['Date', 'Type', 'Category', 'Description', 'Amount'];
    
    const csvRows = filteredTransactions.map(t => {
      const escapedDescription = `"${(t.description || '').replace(/"/g, '""')}"`;
      return [
        t.date,
        t.type,
        t.category,
        escapedDescription,
        t.amount.toString()
      ].join(',');
    });
    
    const csvContent = [headers.join(','), ...csvRows].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `transactions_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered Transactions
  const filteredTransactions = transactions.filter(t => {
    const matchesSearch = t.description.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          t.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = filterCategory === 'All' || t.category === filterCategory;
    const matchesStartDate = !filterStartDate || t.date >= filterStartDate;
    const matchesEndDate = !filterEndDate || t.date <= filterEndDate;
    
    return matchesSearch && matchesCategory && matchesStartDate && matchesEndDate;
  });

  // Calculations (based on filtered data)
  const totalIncome = filteredTransactions.filter(t => t.type === 'income').reduce((acc, curr) => acc + curr.amount, 0);
  const totalExpense = filteredTransactions.filter(t => t.type === 'expense').reduce((acc, curr) => acc + curr.amount, 0);
  const balance = totalIncome - totalExpense;

  // Chart Data Preparation (based on filtered data)
  const expensesByCategory = filteredTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, curr) => {
      acc[curr.category] = (acc[curr.category] || 0) + curr.amount;
      return acc;
    }, {} as Record<string, number>);

  const pieData = Object.entries(expensesByCategory)
    .map(([name, value]) => ({ name, value: value as number }))
    .sort((a, b) => b.value - a.value);

  // Group by date for area chart (last 7 days or so, based on filtered data if applicable)
  const last7Days = Array.from({length: 7}, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d.toISOString().split('T')[0];
  }).reverse();

  const areaData = last7Days.map(d => {
    const dayTxs = filteredTransactions.filter(t => t.date === d);
    return {
      date: format(new Date(d), 'MMM dd'),
      income: dayTxs.filter(t => t.type === 'income').reduce((acc, curr) => acc + curr.amount, 0),
      expense: dayTxs.filter(t => t.type === 'expense').reduce((acc, curr) => acc + curr.amount, 0)
    };
  });

  // Budget Calculations
  const budgetExpenses = filteredTransactions.filter(t => t.type === 'expense');
  
  const categorySpending = budgetExpenses.reduce((acc, curr) => {
    acc[curr.category] = (acc[curr.category] || 0) + curr.amount;
    return acc;
  }, {} as Record<string, number>);

  if (loading) {
    return <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-500">Loading data...</div>;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* Header */}
      <header className="border-b border-zinc-800/50 bg-zinc-950/50 backdrop-blur-xl sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-zinc-950">
              <Wallet size={18} strokeWidth={2.5} />
            </div>
            <span className="font-semibold text-lg tracking-tight">PS_Expense Tracker</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-zinc-400 hidden sm:block">{currentUser?.email}</span>
            <button 
              onClick={handleLogout}
              className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        
        {/* Top Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="bg-zinc-900/50 border border-zinc-800/50 rounded-2xl p-6 relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Wallet size={64} />
            </div>
            <p className="text-sm font-medium text-zinc-400 mb-1">Total Balance</p>
            <h3 className="text-4xl font-light tracking-tight text-white mb-4">
              ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </h3>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-zinc-500">Updated just now</span>
            </div>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
            className="bg-zinc-900/50 border border-zinc-800/50 rounded-2xl p-6 relative overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="absolute top-0 right-0 p-6 opacity-10 text-emerald-500">
                <TrendingUp size={64} />
              </div>
              <p className="text-sm font-medium text-zinc-400 mb-1">Total Income</p>
              <h3 className="text-3xl font-light tracking-tight text-emerald-400 mb-4">
                +₹{totalIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </h3>
            </div>
            <button
              onClick={() => {
                setType('income');
                setEditingId(null);
                setAmount('');
                setDescription('');
                setDate(new Date().toISOString().split('T')[0]);
                setFrequency('none');
                window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
              }}
              className="mt-2 flex items-center justify-center gap-2 w-full py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg transition-colors text-sm font-medium"
            >
              <Plus size={16} />
              Add Income
            </button>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
            className="bg-zinc-900/50 border border-zinc-800/50 rounded-2xl p-6 relative overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="absolute top-0 right-0 p-6 opacity-10 text-red-500">
                <TrendingDown size={64} />
              </div>
              <p className="text-sm font-medium text-zinc-400 mb-1">Total Expenses</p>
              <h3 className="text-3xl font-light tracking-tight text-red-400 mb-4">
                -₹{totalExpense.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </h3>
            </div>
            <button
              onClick={() => {
                setType('expense');
                setEditingId(null);
                setAmount('');
                setDescription('');
                setDate(new Date().toISOString().split('T')[0]);
                setFrequency('none');
                window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
              }}
              className="mt-2 flex items-center justify-center gap-2 w-full py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors text-sm font-medium"
            >
              <Plus size={16} />
              Add Expense
            </button>
          </motion.div>
        </div>

        {/* Charts & Actions Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Main Chart */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
            className="lg:col-span-2 bg-zinc-900/30 border border-zinc-800/50 rounded-2xl p-6"
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium flex items-center gap-2">
                <Activity size={18} className="text-emerald-500" />
                Cash Flow (Last 7 Days)
              </h3>
            </div>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={areaData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value}`} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '12px', color: '#fff' }}
                    itemStyle={{ color: '#fff' }}
                  />
                  <Area type="monotone" dataKey="income" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorIncome)" />
                  <Area type="monotone" dataKey="expense" stroke="#ef4444" strokeWidth={2} fillOpacity={1} fill="url(#colorExpense)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </motion.div>

          {/* Category Breakdown */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}
            className="bg-zinc-900/30 border border-zinc-800/50 rounded-2xl p-6 flex flex-col"
          >
            <h3 className="text-lg font-medium flex items-center gap-2 mb-6">
              <PieChartIcon size={18} className="text-emerald-500" />
              Expenses by Category
            </h3>
            
            {pieData.length > 0 ? (
              <div className="flex-1 flex flex-col">
                <div className="h-[200px] w-full mb-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '12px', color: '#fff' }}
                        itemStyle={{ color: '#fff' }}
                        formatter={(value: number) => `₹${value.toLocaleString('en-IN')}`}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-3 overflow-y-auto flex-1 pr-2 custom-scrollbar">
                  {pieData.map((entry, index) => (
                    <div key={entry.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                        <span className="text-zinc-300">{entry.name}</span>
                      </div>
                      <span className="font-medium text-white">₹{entry.value.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-zinc-500 text-sm">
                No expenses recorded yet.
              </div>
            )}
          </motion.div>
        </div>

        {/* Budgets Row */}
        <div className="bg-zinc-900/30 border border-zinc-800/50 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-medium flex items-center gap-2">
              <Target size={18} className="text-emerald-500" />
              Monthly Budgets
            </h3>
            <button 
              onClick={() => setIsSettingBudget(!isSettingBudget)}
              className="text-sm text-emerald-500 hover:text-emerald-400 font-medium"
            >
              {isSettingBudget ? 'Cancel' : 'Set Budget'}
            </button>
          </div>

          {isSettingBudget && (
            <form onSubmit={handleSetBudget} className="mb-6 flex flex-col sm:flex-row gap-4 items-end bg-zinc-950 p-4 rounded-xl border border-zinc-800">
              <div className="flex-1 w-full">
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Category</label>
                <select
                  value={budgetCategory}
                  onChange={(e) => setBudgetCategory(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1 w-full">
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Amount (₹)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  placeholder="0.00"
                />
              </div>
              <button
                type="submit"
                className="w-full sm:w-auto bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-semibold px-6 py-2 rounded-lg transition-colors"
              >
                Save
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {budgets.length === 0 ? (
              <div className="col-span-full text-center py-8 text-zinc-500 text-sm">
                No budgets set. Create one to track your spending!
              </div>
            ) : (
              budgets.map(budget => {
                const spent = categorySpending[budget.category] || 0;
                const percentage = Math.min((spent / budget.amount) * 100, 100);
                const isOverBudget = spent > budget.amount;

                return (
                  <div key={budget.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 group relative">
                    <button 
                      onClick={() => handleDeleteBudget(budget.id)}
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1.5 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                    >
                      <Trash2 size={14} />
                    </button>
                    <div className="flex justify-between items-end mb-2">
                      <span className="font-medium text-zinc-300">{budget.category}</span>
                      <div className="text-right">
                        <span className={`text-lg font-semibold ${isOverBudget ? 'text-red-400' : 'text-white'}`}>
                          ₹{spent.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs text-zinc-500 ml-1">/ ₹{budget.amount.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                    <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${isOverBudget ? 'bg-red-500' : percentage > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    {isOverBudget && (
                      <p className="text-xs text-red-400 mt-2 text-right">Over budget by ₹{(spent - budget.amount).toLocaleString('en-IN')}</p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Recent Transactions & Add Button */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}
            className="lg:col-span-2 bg-zinc-900/30 border border-zinc-800/50 rounded-2xl p-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <h3 className="text-lg font-medium">Transactions</h3>
              
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportCSV}
                  className="p-2 text-zinc-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors flex items-center gap-2 text-sm font-medium"
                  title="Export to CSV"
                >
                  <Download size={16} />
                  <span className="hidden sm:inline">Export</span>
                </button>
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input 
                    type="text" 
                    placeholder="Search..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 rounded-lg pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 w-full sm:w-48"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 p-4 bg-zinc-950 rounded-xl border border-zinc-800">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Category</label>
                <select 
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                >
                  <option value="All">All Categories</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">From Date</label>
                <input 
                  type="date" 
                  value={filterStartDate}
                  onChange={(e) => setFilterStartDate(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">To Date</label>
                <input 
                  type="date" 
                  value={filterEndDate}
                  onChange={(e) => setFilterEndDate(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
            </div>
            
            <div className="space-y-4">
              {filteredTransactions.length === 0 ? (
                <div className="text-center py-12 text-zinc-500">
                  No transactions found.
                </div>
              ) : (
                filteredTransactions.slice(0, 50).map((t) => (
                  <div key={t.id} className="group flex items-center justify-between p-4 rounded-xl hover:bg-zinc-800/50 transition-colors border border-transparent hover:border-zinc-800">
                    <div className="flex items-center gap-4">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${t.type === 'income' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}`}>
                        {t.type === 'income' ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
                      </div>
                      <div>
                        <p className="font-medium text-zinc-100 flex items-center gap-2">
                          {t.description || t.category}
                          {t.isRecurring && <Repeat size={14} className="text-emerald-500" />}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-zinc-500 mt-1">
                          <span>{t.category}</span>
                          <span>•</span>
                          <span>{format(new Date(t.date), 'MMM dd, yyyy')}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`font-medium ${t.type === 'income' ? 'text-emerald-400' : 'text-zinc-100'}`}>
                        {t.type === 'income' ? '+' : '-'}₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                        <button 
                          onClick={() => handleEdit(t)}
                          className="p-2 text-zinc-500 hover:text-blue-400 hover:bg-blue-500/10 rounded-lg transition-all"
                        >
                          <Pencil size={16} />
                        </button>
                        <button 
                          onClick={() => handleDelete(t.id)}
                          className="p-2 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>

          {/* Add/Edit Transaction Form */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
            className="bg-zinc-900/50 border border-zinc-800/50 rounded-2xl p-6 h-fit sticky top-24"
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium">{editingId ? 'Edit Transaction' : 'Add Transaction'}</h3>
              {editingId && (
                <button onClick={cancelEdit} className="p-1 text-zinc-500 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors">
                  <X size={18} />
                </button>
              )}
            </div>
            
            <form onSubmit={handleAddTransaction} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-950 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setType('expense')}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors ${type === 'expense' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  Expense
                </button>
                <button
                  type="button"
                  onClick={() => setType('income')}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors ${type === 'income' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  Income
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Amount (₹)</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all text-lg font-medium"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all appearance-none"
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Date</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all"
                />
              </div>

              {!editingId && (
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Recurring</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all appearance-none"
                  >
                    <option value="none">Does not repeat</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1 uppercase tracking-wider">Description (Optional)</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-all"
                  placeholder="What was this for?"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-semibold py-3 rounded-xl transition-colors mt-2 flex items-center justify-center gap-2"
              >
                {editingId ? <Pencil size={18} /> : <Plus size={18} />}
                {editingId ? 'Save Changes' : `Add ${type === 'income' ? 'Income' : 'Expense'}`}
              </button>
            </form>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
