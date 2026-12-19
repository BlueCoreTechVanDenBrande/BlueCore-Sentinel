"use strict";

// CONFIGURATION
const MAX_PARTICLES = 55;
const CONNECTION_DISTANCE = 130;
const PARTICLE_SPEED = 0.22;
const TARGET_FPS = 30;

const canvas = document.getElementById("network-background");
const ctx = canvas.getContext("2d");

if (ctx) {
    let particles = [];
    let width = 0;
    let height = 0;
    let lastFrame = 0;

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;

    function resize() {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;

        const count = Math.min(
            MAX_PARTICLES,
            Math.max(15, Math.floor(width / 25))
        );

        particles = Array.from({ length: count }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * PARTICLE_SPEED,
            vy: (Math.random() - 0.5) * PARTICLE_SPEED
        }));
    }

    function draw(move) {
        ctx.clearRect(0, 0, width, height);

        for (const p of particles) {
            if (move) {
                p.x += p.vx;
                p.y += p.vy;

                if (p.x < 0) p.x = width;
                if (p.x > width) p.x = 0;
                if (p.y < 0) p.y = height;
                if (p.y > height) p.y = 0;
            }

            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(54,217,255,0.30)";
            ctx.fill();
        }

        for (let i = 0; i < particles.length; i++) {
            for (let j = i + 1; j < particles.length; j++) {
                const a = particles[i];
                const b = particles[j];

                const distance = Math.hypot(
                    a.x - b.x,
                    a.y - b.y
                );

                if (distance < CONNECTION_DISTANCE) {
                    const opacity =
                        (1 - distance / CONNECTION_DISTANCE) * 0.12;

                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.strokeStyle =
                        `rgba(54,160,230,${opacity})`;
                    ctx.lineWidth = 0.6;
                    ctx.stroke();
                }
            }
        }
    }

    function animate(time) {
        requestAnimationFrame(animate);

        if (document.hidden) return;

        if (time - lastFrame < 1000 / TARGET_FPS) return;

        lastFrame = time;
        draw(true);
    }

    window.addEventListener("resize", () => {
        resize();
        draw(false);
    });

    resize();
    draw(false);

    if (!reducedMotion) {
        requestAnimationFrame(animate);
    }
}
