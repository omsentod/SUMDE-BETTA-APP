'use client';
import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { usePathname } from 'next/navigation';

const ThemeContext = createContext();
const TASKS_THEME_STORAGE_KEY = 'sumde-tasks-theme';
const FINANCE_THEME_STORAGE_KEY = 'sumde-finance-theme';

export function ThemeProvider({ children }) {
    const pathname = usePathname() || '';
    const isTasksRoute = pathname.startsWith('/tasks');
    const isFinanceRoute = pathname.startsWith('/finance');
    const [tasksTheme, setTasksTheme] = useState('dark');
    const [financeTheme, setFinanceTheme] = useState('light');

    // Hydrate workspace theme preferences; storefront/admin routes stay in light mode
    useEffect(() => {
        const storedTasks = localStorage.getItem(TASKS_THEME_STORAGE_KEY);
        if (storedTasks === 'light' || storedTasks === 'dark') {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- SSR-safe localStorage hydration
            setTasksTheme(storedTasks);
        }
        const storedFinance = localStorage.getItem(FINANCE_THEME_STORAGE_KEY);
        if (storedFinance === 'light' || storedFinance === 'dark') {
            setFinanceTheme(storedFinance);
        }
    }, []);

    const theme = isTasksRoute ? tasksTheme : isFinanceRoute ? financeTheme : 'light';

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
    }, [theme]);

    const toggleTheme = useCallback(() => {
        if (isTasksRoute) {
            setTasksTheme((prev) => {
                const next = prev === 'dark' ? 'light' : 'dark';
                localStorage.setItem(TASKS_THEME_STORAGE_KEY, next);
                return next;
            });
            return;
        }
        if (isFinanceRoute) {
            setFinanceTheme((prev) => {
                const next = prev === 'dark' ? 'light' : 'dark';
                localStorage.setItem(FINANCE_THEME_STORAGE_KEY, next);
                return next;
            });
        }
    }, [isTasksRoute, isFinanceRoute]);

    const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    return useContext(ThemeContext);
}
