'use client';
import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { usePathname } from 'next/navigation';

const ThemeContext = createContext();
const TASKS_THEME_STORAGE_KEY = 'sumde-tasks-theme';

export function ThemeProvider({ children }) {
    const pathname = usePathname() || '';
    const isTasksRoute = pathname.startsWith('/tasks');
    const [tasksTheme, setTasksTheme] = useState('dark');

    // Hydrate task workspace theme preference; all other routes are locked to light mode
    useEffect(() => {
        const stored = localStorage.getItem(TASKS_THEME_STORAGE_KEY);
        if (stored === 'light' || stored === 'dark') {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- SSR-safe localStorage hydration
            setTasksTheme(stored);
        }
    }, []);

    const theme = isTasksRoute ? tasksTheme : 'light';

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
    }, [theme]);

    const toggleTheme = useCallback(() => {
        if (!isTasksRoute) return;
        setTasksTheme((prev) => {
            const next = prev === 'dark' ? 'light' : 'dark';
            localStorage.setItem(TASKS_THEME_STORAGE_KEY, next);
            return next;
        });
    }, [isTasksRoute]);

    const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    return useContext(ThemeContext);
}
