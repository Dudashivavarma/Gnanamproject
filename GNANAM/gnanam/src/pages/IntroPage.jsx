import React from 'react';
import { useNavigate } from 'react-router-dom';
import '../styles/IntroPage.css';

export default function IntroPage() {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate('/main');
  };

  return (
   
    

  <div className="intro-page" onClick={handleClick}>
     <div className='logo-container'>
     <h1 className="logo-text">GNANAM</h1>
      <h1 className="logo-text-telugu">జ్ఞానం</h1>

       </div>

   </div>

  );
}
