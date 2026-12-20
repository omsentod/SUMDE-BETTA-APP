import "./globals.css";
import LayoutWrapper from "@/components/LayoutWrapper";
import TopProgressBar from "@/components/TopProgressBar";
import InteractiveAtmosphereBackground from "@/components/InteractiveAtmosphereBackground";
import { CartProvider } from "@/context/CartContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import { ProductProvider } from "@/context/ProductContext";
import { ToastProvider } from "@/context/ToastContext";
import { VipProvider } from "@/context/VipContext";
import PwaRegister from "@/components/PwaRegister";
import { Inter } from "next/font/google";

const inter = Inter({
    subsets: ["latin"],
    display: "swap",
    variable: "--font-inter",
});

export const metadata = {
    title: "SUMDE BETTA | Koleksi Akuatik Eksklusif",
    description: "Beli Ikan Cupang Hias Kualitas Pilihan & Gallery Eksklusif. Pembayaran Otomatis Menggunakan QRIS.",
    applicationName: "SUMDE BETTA",
    appleWebApp: {
        capable: true,
        title: "SUMDE BETTA",
        statusBarStyle: "default",
    },
    formatDetection: { telephone: false },
    icons: {
        icon: [{ url: "/img/logo.png", type: "image/png" }],
        apple: [{ url: "/img/logo.png", sizes: "256x256", type: "image/png" }],
    },
    other: {
        "mobile-web-app-capable": "yes",
    },
};

export const viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
        { media: "(prefers-color-scheme: dark)", color: "#111111" },
    ],
};

export default function RootLayout({ children }) {
    return (
        <html lang="id" className={inter.variable}>
            <head>
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
            </head>
            <body>
                <PwaRegister />
                <TopProgressBar />
                <ThemeProvider>
                    <VipProvider>
                        <InteractiveAtmosphereBackground />
                        <AuthProvider>
                            <ProductProvider>
                                <CartProvider>
                                    <ToastProvider>
                                        <LayoutWrapper>{children}</LayoutWrapper>
                                    </ToastProvider>
                                </CartProvider>
                            </ProductProvider>
                        </AuthProvider>
                    </VipProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}