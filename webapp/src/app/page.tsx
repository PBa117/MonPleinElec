import React from 'react';
import SearchForm from '../components/SearchForm';
import AppHeader from '../components/AppHeader';
import Image from 'next/image';

export default function Home() {
  return (
    <>
      <AppHeader />
      <div className="animate-fade-in">
        {/* Banner Image */}
      <div style={{
        position: 'relative',
        width: '100%',
        maxWidth: '1400px',
        margin: '0 auto 2rem auto',
        borderRadius: '0 0 24px 24px',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
        display: 'flex'
      }}>
        <Image 
          src="/header_MonPleinElec.jpg" 
          alt="MonPleinElec Header Background"
          width={1000}
          height={300}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          priority
        />
      </div>

      {/* Title & Description */}
      <div style={{ textAlign: 'center', padding: '0 1rem', marginBottom: '3rem' }}>
        <p style={{ 
          fontSize: '1.2rem', 
          color: 'var(--text-secondary)', 
          maxWidth: '800px', 
          margin: '0 auto',
          fontWeight: 500
        }}>
          Comparez les coûts de recharge pour vos grands trajets en véhicule électrique, et découvrez le scénario le plus économique.
        </p>
      </div>

      {/* Main Content */}
      <div className="container" style={{ paddingBottom: '4rem' }}>
        <SearchForm />
      </div>
      </div>
    </>
  );
}
