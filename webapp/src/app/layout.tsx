import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MonPleinElec | Comparateur de recharge VE",
  description: "Préparez votre grand trajet en véhicule électrique. Comparez les coûts de recharge et trouvez les meilleurs abonnements pour payer moins cher.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>
        <main>
          {children}
        </main>
      </body>
    </html>
  );
}
