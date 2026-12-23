/**
 * Ghost Shop Premium Toast Notification Library
 * Designed by Antigravity
 * 
 * Simply include this script on any HTML page:
 * <script src="js/toast.js"></script>
 * 
 * Usage:
 * showToast("Clé de licence copiée !", "success");
 * showToast("Une erreur est survenue lors de la connexion.", "error");
 * showToast("Information : Votre licence expire bientôt.", "info");
 * showToast("Attention : Vous devez posséder le Ghost Lua standard.", "warning");
 */

(function () {
    // 1. Inject Premium Toast Styles
    const css = `
        #premium-toast-container {
            position: fixed;
            top: 24px;
            right: 24px;
            z-index: 100000;
            display: flex;
            flex-direction: column;
            gap: 12px;
            pointer-events: none;
            max-width: 410px;
            width: calc(100% - 48px);
        }

        .premium-toast {
            position: relative;
            display: flex;
            align-items: center;
            gap: 16px;
            background: rgba(10, 10, 16, 0.88);
            backdrop-filter: blur(25px);
            -webkit-backdrop-filter: blur(25px);
            padding: 16px 22px;
            border-radius: 12px;
            color: #f8fafc;
            overflow: hidden;
            pointer-events: auto;
            cursor: pointer;
            
            border-left: 4px solid currentColor;
            border-top: 1px solid rgba(255, 255, 255, 0.05);
            border-right: 1px solid rgba(255, 255, 255, 0.03);
            border-bottom: 1px solid rgba(255, 255, 255, 0.03);
            
            box-shadow: 
                0 15px 35px rgba(0, 0, 0, 0.65), 
                0 0 25px rgba(var(--neon-glow), 0.15),
                inset 0 1px 0 rgba(255, 255, 255, 0.05);
            
            /* GPU hardware acceleration promotion to avoid any layout freeze */
            will-change: transform, opacity;
            
            /* Cinematic GPU-Accelerated Expansion */
            transform-origin: right;
            animation: premium-toast-reveal 0.45s cubic-bezier(0.25, 1, 0.5, 1) forwards;
            
            transition: transform 0.25s cubic-bezier(0.25, 0.8, 0.25, 1), border-color 0.2s ease, box-shadow 0.25s ease;
        }
        
        /* ... Staggered animation rules ... */
        .premium-toast-icon,
        .premium-toast-body,
        .premium-toast-close {
            opacity: 0;
            will-change: transform, opacity;
            animation: premium-toast-content-fade 0.35s cubic-bezier(0.25, 1, 0.5, 1) 0.2s forwards;
        }

        /* Diagonal holographic light sweep - Fully GPU accelerated transform */
        .premium-toast::after {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 40%;
            height: 100%;
            background: linear-gradient(
                90deg, 
                rgba(255, 255, 255, 0) 0%, 
                rgba(255, 255, 255, 0.15) 50%, 
                rgba(255, 255, 255, 0) 100%
            );
            transform: translateX(-150%) skewX(-25deg);
            pointer-events: none;
            animation: premium-toast-shimmer-sweep 0.7s cubic-bezier(0.25, 1, 0.5, 1) 0.4s forwards;
        }

        @keyframes premium-toast-reveal {
            0% {
                transform: translateX(80px) scaleX(0.05);
                opacity: 0;
            }
            100% {
                transform: translateX(0) scaleX(1);
                opacity: 1;
            }
        }

        @keyframes premium-toast-content-fade {
            from {
                opacity: 0;
                transform: translateX(15px);
            }
            to {
                opacity: 1;
                transform: translateX(0);
            }
        }

        @keyframes premium-toast-shimmer-sweep {
            from { transform: translateX(-150%) skewX(-25deg); }
            to { transform: translateX(350%) skewX(-25deg); }
        }

        .premium-toast:hover {
            transform: translateY(-3px) scale(1.015);
            border-right-color: rgba(255, 255, 255, 0.1);
            box-shadow: 
                0 20px 45px rgba(0, 0, 0, 0.75), 
                0 0 35px rgba(var(--neon-glow), 0.28),
                inset 0 1px 0 rgba(255, 255, 255, 0.1);
        }

        .premium-toast.removing {
            animation: premium-toast-exit 0.35s cubic-bezier(0.25, 1, 0.5, 1) forwards !important;
        }

        @keyframes premium-toast-exit {
            0% {
                transform: translateY(0) scale(1);
                opacity: 1;
                filter: blur(0);
            }
            100% {
                transform: translateY(-20px) scale(0.92);
                opacity: 0;
                filter: blur(8px);
            }
        }

        .premium-toast-icon {
            font-size: 1.75rem;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 48px;
            height: 48px;
            flex-shrink: 0;
            border-radius: 10px;
        }

        .premium-toast-body {
            flex-grow: 1;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }

        .premium-toast-title {
            font-family: 'Poppins', sans-serif;
            font-weight: 700;
            font-size: 0.94rem;
            letter-spacing: 0.8px;
            text-transform: uppercase;
            margin: 0;
            padding: 0;
        }

        .premium-toast-message {
            color: #94a3b8;
            font-size: 0.88rem;
            line-height: 1.45;
            margin: 0;
        }

        .premium-toast-close {
            background: transparent;
            border: none;
            color: rgba(255, 255, 255, 0.3);
            cursor: pointer;
            padding: 0;
            font-size: 0.95rem;
            line-height: 1;
            transition: color 0.2s ease;
            flex-shrink: 0;
            margin-top: 2px;
        }

        .premium-toast-close:hover {
            color: #fff;
        }

        /* Progress Bar indicating time remaining */
        .premium-toast-progress {
            position: absolute;
            bottom: 0;
            left: 0;
            height: 3px;
            width: 100%;
            background: currentColor;
            opacity: 0.35;
            transform-origin: left;
            animation: premium-toast-progress-anim linear forwards;
        }

        @keyframes premium-toast-progress-anim {
            from { transform: scaleX(1); }
            to { transform: scaleX(0); }
        }

        /* Success Variant */
        .premium-toast.success {
            --neon-glow: 16, 185, 129;
            border-color: rgba(16, 185, 129, 0.35);
            color: #10b981;
        }
        .premium-toast.success .premium-toast-title { color: #34d399; }
        .premium-toast.success .premium-toast-icon { background: rgba(16, 185, 129, 0.1); }

        /* Error Variant */
        .premium-toast.error {
            --neon-glow: 239, 68, 68;
            border-color: rgba(239, 68, 68, 0.35);
            color: #ef4444;
        }
        .premium-toast.error .premium-toast-title { color: #f87171; }
        .premium-toast.error .premium-toast-icon { background: rgba(239, 68, 68, 0.1); }

        /* Info Variant */
        .premium-toast.info {
            --neon-glow: 99, 102, 241;
            border-color: rgba(99, 102, 241, 0.35);
            color: #6366f1;
        }
        .premium-toast.info .premium-toast-title { color: #818cf8; }
        .premium-toast.info .premium-toast-icon { background: rgba(99, 102, 241, 0.1); }

        /* Warning Variant */
        .premium-toast.warning {
            --neon-glow: 245, 158, 11;
            border-color: rgba(245, 158, 11, 0.35);
            color: #f59e0b;
        }
        .premium-toast.warning .premium-toast-title { color: #fbbf24; }
        .premium-toast.warning .premium-toast-icon { background: rgba(245, 158, 11, 0.1); }
    `;

    const style = document.createElement('style');
    style.innerHTML = css;
    document.head.appendChild(style);

    // 2. Global Toast Function Definition
    window.showToast = function (message, type = 'info', duration = 4000) {
        // Ensure container exists
        let container = document.getElementById('premium-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'premium-toast-container';
            document.body.appendChild(container);
        }

        // Create the toast node
        const toast = document.createElement('div');
        toast.className = `premium-toast ${type}`;

        // Match the correct icon & title
        let innerIconHTML = '';
        let defaultTitle = 'Information';
        if (type === 'success') {
            innerIconHTML = `<img src="img/logo.png" alt="Ghost Logo" style="width: 34px; height: 34px; object-fit: contain; filter: drop-shadow(0 0 5px rgba(16, 185, 129, 0.45));">`;
            defaultTitle = 'Succès';
        } else if (type === 'error') {
            innerIconHTML = `<i class="fa-solid fa-triangle-exclamation"></i>`;
            defaultTitle = 'Erreur';
        } else if (type === 'warning') {
            innerIconHTML = `<i class="fa-solid fa-circle-exclamation"></i>`;
            defaultTitle = 'Attention';
        } else {
            innerIconHTML = `<i class="fa-solid fa-circle-info"></i>`;
            defaultTitle = 'Information';
        }

        toast.innerHTML = `
            <div class="premium-toast-icon">
                ${innerIconHTML}
            </div>
            <div class="premium-toast-body">
                <h4 class="premium-toast-title">${defaultTitle}</h4>
                <p class="premium-toast-message">${message}</p>
            </div>
            <button class="premium-toast-close">
                <i class="fa-solid fa-xmark"></i>
            </button>
            <div class="premium-toast-progress" style="animation-duration: ${duration}ms;"></div>
        `;

        container.appendChild(toast);

        // Setup removal handlers
        let autoRemoveTimeout;
        const removeToast = () => {
            clearTimeout(autoRemoveTimeout);
            toast.classList.add('removing');
            toast.addEventListener('transitionend', () => {
                toast.remove();
                // Remove container if empty
                if (container.children.length === 0) {
                    container.remove();
                }
            });
        };

        // Dismiss on click or close click
        toast.querySelector('.premium-toast-close').addEventListener('click', (e) => {
            e.stopPropagation();
            removeToast();
        });
        toast.addEventListener('click', removeToast);

        // Auto remove after duration
        autoRemoveTimeout = setTimeout(removeToast, duration);
    };
})();
