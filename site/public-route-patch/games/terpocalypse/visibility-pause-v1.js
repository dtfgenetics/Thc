(()=>{
  const heldKeyboardCodes=[
    'KeyW','KeyA','KeyS','KeyD',
    'ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
    'ShiftLeft','ShiftRight','Space'
  ];

  function releaseHeldTouchControls(){
    document.querySelectorAll('[data-hold].active').forEach(button=>{
      button.dispatchEvent(new Event('pointercancel',{bubbles:true,cancelable:true}));
    });
  }

  function releaseHeldKeyboardControls(){
    heldKeyboardCodes.forEach(code=>{
      window.dispatchEvent(new KeyboardEvent('keyup',{code,bubbles:true}));
    });
  }

  function pauseAndReleaseControls(){
    releaseHeldTouchControls();
    releaseHeldKeyboardControls();
    window.dispatchEvent(new Event('terpocalypse:pause'));
  }

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)pauseAndReleaseControls();
  });
  window.addEventListener('blur',pauseAndReleaseControls);
})();
