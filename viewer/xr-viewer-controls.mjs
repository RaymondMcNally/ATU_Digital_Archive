// The archive viewer's own headset controls, for the pages that build their own scene (the Proposals
// page and the shared room), so a headset works the same everywhere on the site.
//
// Copied unchanged from the SuperSplat Viewer 1.43.2 bundle in this folder (index.js), MIT licence,
// (c) PlayCanvas Ltd, see LICENSE.txt and THIRD_PARTY_NOTICES.md beside it:
//   XrPalmMenu     the menu on the left controller (X) or an open palm, pointed at with the other ray
//   XrArPlacement  AR: hold the trigger (or pinch), point at a floor or table, let go to place
//   XrGrabMove     VR, a scene: squeeze both grips to drag yourself through it, swing to turn, spread
//                  or raise the hands to scale
//   XrObjectGrab   an object, or AR's tabletop: squeeze both grips to move, turn and scale it about its base
// When the viewer is upgraded, copy these classes again from its bundle.
import { ADDRESS_CLAMP_TO_EDGE, BLENDEQUATION_ADD, BLENDMODE_SRC_ALPHA, BLENDMODE_ZERO, BLEND_NORMAL, BlendState, BoundingBox, CULLFACE_NONE, Entity, Mat4, PIXELFORMAT_SRGBA8, Quat, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, StandardMaterial, Texture, Vec3, XRTRACKABLE_MESH, XRTRACKABLE_PLANE, math } from 'playcanvas';

// the draw bucket of what XR draws over the scene (as the viewer's)
const XR_OVERLAY_DRAW_BUCKET = 0;

// The menu's rows, a column centred on its anchor (meters, at real size), each ROW_HEIGHT tall and
// drawn at PIXELS per meter: a hand's length across, read from about 40 cm
const ROW_WIDTH = 0.12;
const ROW_HEIGHT$1 = 0.024;
const ROW_GAP$1 = 0.004;
const PIXELS$1 = 4000;
// Where the menu shows, as the engine's XrMenu script does it: an open hand, at least FINGERS_OPEN
// of its four fingers' tips more than FINGER_REACH from their knuckles, its palm facing the eyes
// within PALM_FACING (the cosine), puts the menu PALM_OFFSET out from the middle of the palm,
// facing the eyes; a controller's TOGGLE_BUTTON opens and closes it on that controller,
// CONTROLLER_OFFSET towards the eyes and facing them, however the controller is held. It follows
// its anchor at FOLLOW_SPEED (a lerp a second)
const FINGER_REACH = 0.06;
const FINGERS_OPEN = 3;
const PALM_OFFSET = 0.06;
const CONTROLLER_OFFSET = 0.06;
const TOGGLE_BUTTON = 4;
const FOLLOW_SPEED = 25;
// The other hand's index fingertip pokes a row: within POKE_HOVER in front of it, it highlights
// it, and closer than POKE_PRESS (or through it, up to POKE_BEHIND) it presses it, once: the next
// press waits for the fingertip to be back more than POKE_RELEASE in front of the menu's plane,
// and POKE_COOLDOWN seconds. A poked row shows pressed for POKE_FLASH seconds
const POKE_HOVER = 0.03;
const POKE_PRESS = 0.006;
const POKE_RELEASE = 0.015;
const POKE_COOLDOWN = 0.3;
const POKE_FLASH = 0.15;
// The rows fade and drop in over ROW_TIME seconds each, STAGGER apart down the column, from DROP
// above and at ROW_GROW of their size; closing plays it back from the bottom row. A switch's knob
// slides over KNOB_TIME. A pressed quad shrinks to PRESS_SCALE while the select stays on it
const ROW_TIME = 0.12;
const STAGGER = 0.04;
const DROP = 0.004;
const ROW_GROW = 0.96;
const KNOB_TIME = 0.15;
const PRESS_SCALE = 0.95;
// the pointing cursor: a dot where a controller's ray meets the menu's plane, shown within
// CURSOR_REACH of the column's middle while the menu is open
const CURSOR_SIZE = 0.004;
const CURSOR_REACH = 0.15;
// A press clicks, a short falling tone, and pulses a controller's haptic actuator
const CLICK_PITCH = 1500;
const CLICK_DROP = 700;
const CLICK_TIME = 0.05;
const CLICK_GAIN = 0.08;
const PULSE_STRENGTH = 0.4;
const PULSE_MS = 25;
const GLASS = 'rgba(20, 22, 28, 0.86)';
const GLASS_HOVER = 'rgba(58, 62, 72, 0.92)';
const GLASS_PRESS = 'rgba(88, 94, 108, 0.96)';
const ON = '#4cc38a';
const OFF = 'rgba(255, 255, 255, 0.28)';
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
// a submenu's first row, back to the main page
const BACK = '‹  Back';
const rayOrigin = new Vec3();
const rayDirection = new Vec3();
const localOrigin = new Vec3();
const localDirection = new Vec3();
const inverse$2 = new Mat4();
const along = new Vec3();
const across$1 = new Vec3();
const normal = new Vec3();
const target$1 = new Vec3();
const toEyes = new Vec3();
const position$2 = new Vec3();
const rotation$3 = new Quat();
const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
};
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
// moves value toward goal by step
const approach$1 = (value, goal, step) => value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
// A quad of a canvas, drawn as painted over the scene, a child of `parent` facing its +z, hidden;
// width and height in meters, drawn at `pixels` per meter
const createQuad = (app, parent, width, height, pixels) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * pixels);
    canvas.height = Math.round(height * pixels);
    // the canvas holds srgb colours, which a linear texture would brighten on the way out
    const texture = new Texture(app.graphicsDevice, {
        name: 'sse-xr-quad',
        width: canvas.width,
        height: canvas.height,
        format: PIXELFORMAT_SRGBA8,
        mipmaps: false,
        addressU: ADDRESS_CLAMP_TO_EDGE,
        addressV: ADDRESS_CLAMP_TO_EDGE
    });
    const material = new StandardMaterial();
    // drawn as painted: no light, sky, fog or the scene's tonemapping
    material.useLighting = false;
    material.useSkybox = false;
    material.useFog = false;
    material.useTonemap = false;
    material.diffuse.set(0, 0, 0);
    material.emissive.set(1, 1, 1);
    material.emissiveMap = texture;
    material.opacityMap = texture;
    material.opacityMapChannel = 'a';
    material.blendType = BLEND_NORMAL;
    // its depth goes to the compositor where it is drawn, so the background is not
    // reprojected through it, and it draws over the scene
    material.alphaTest = 0.1;
    material.depthTest = false;
    material.update();
    const entity = new Entity('XrQuad', app);
    entity.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false });
    entity.render.material = material;
    for (const meshInstance of entity.render.meshInstances)
        meshInstance.drawBucket = XR_OVERLAY_DRAW_BUCKET;
    // the plane lies flat facing up; stood up, it faces the parent's +z
    entity.setLocalEulerAngles(90, 0, 0);
    entity.setLocalScale(width, 1, height);
    entity.enabled = false;
    parent.addChild(entity);
    return { entity, canvas, texture, material };
};
const uploadQuad = (quad) => {
    quad.texture.setSource(quad.canvas);
    quad.texture.upload();
};
/**
 * A menu for XR sessions held in the hand, shown and placed as the engine's XrMenu script does:
 * an open palm facing the eyes shows it just out from the palm, facing the eyes, the left hand's
 * when it is tracked and the other's otherwise; with controllers, the menu button of the left one
 * (or the other) opens and closes it on that controller. The other hand's index fingertip pokes a
 * row to press it. A controller's ray points at a row, highlighting it and showing a dot where it
 * meets the menu, and its select presses the row it starts on, which runs when the select ends
 * still on it, as a button does: sliding off before letting go cancels it; Apple Vision Pro's
 * look-and-pinch presses the same way. The viewer hands the menu every select before the
 * navigation aims with it ({@link XrPalmMenu#select}), so the selects it takes do not teleport.
 * A press clicks, pulses a controller, and shows on the row; the rows fade in and out and the
 * switches slide. A stepper's halves are buttons of their own, and one that cannot step is greyed
 * out and takes no press. A submenu's row shows its page in the menu's place, a Back row at its
 * top. The menu scales with a scaled rig, staying the size of the hand.
 */
class XrPalmMenu {
    app;
    camera;
    // the rows of every page, the main page's first, the page each is on, and the page a submenu's
    // row opens; the page shown, 0 the main one
    items = [];
    pageOf = [];
    submenuPage = new Map();
    page = 0;
    // the column's parent, placed at the anchor and facing the eyes
    container;
    // a dot per pointing ray, where it meets the menu's plane
    cursors;
    rows;
    // the hand or controller the menu shows on, and whether its toggle button was down last frame
    anchor = null;
    toggleWasDown = false;
    open = false;
    // how far the column is through opening (0 closed, 1 open), each switch's knob (0 off, 1 on),
    // and each row's opacity as last set
    openness = 0;
    knobs;
    shown;
    // the hovered row, highlighted, and its half where it is a stepper's
    hovered = null;
    hoveredSide = 0;
    // across the row, -0.5 to 0.5 left to right, where the last ray or fingertip to hit one met it
    hitX = 0;
    // a select held on a row
    press = null;
    // the poked row, shown pressed until flashUntil; whether the fingertip has drawn back since the
    // last poke, and when that poke was
    flash = null;
    flashUntil = 0;
    pokeReady = true;
    pokeTime = -Infinity;
    time = 0;
    // made on the first press
    audio = null;
    handles;
    /**
     * @param app - The application.
     * @param camera - The XR camera's entity, which the menu faces; its parent is the rig, whose
     * scale the menu takes.
     * @param items - The menu's rows, top to bottom.
     */
    constructor(app, camera, items) {
        this.app = app;
        this.camera = camera;
        const add = (item, page) => {
            this.items.push(item);
            this.pageOf.push(page);
        };
        for (const item of items)
            add(item, 0);
        for (const item of items) {
            if (!item.submenu)
                continue;
            const page = this.submenuPage.size + 1;
            this.submenuPage.set(item, page);
            add({ label: () => BACK, action: () => this.setPage(0) }, page);
            for (const row of item.submenu)
                add(row, page);
        }
        this.container = new Entity('XrPalmMenu', app);
        app.root.addChild(this.container);
        this.rows = this.items.map(() => this.createQuad(ROW_WIDTH, ROW_HEIGHT$1));
        this.knobs = this.items.map((item) => (item.checked?.() ? 1 : 0));
        this.shown = this.items.map(() => 0);
        this.cursors = [0, 1].map(() => this.createQuad(CURSOR_SIZE, CURSOR_SIZE));
        for (const cursor of this.cursors)
            this.drawCursor(cursor);
        const { xr } = app;
        this.handles = [
            xr.on('start', () => this.hide()),
            xr.on('end', () => this.hide()),
            app.on('update', (dt) => this.update(dt))
        ];
        this.hide();
    }
    /** Whether the menu is open. */
    get isOpen() {
        return this.open;
    }
    /**
     * Whether a select from an input source would be the menu's, as {@link XrPalmMenu#select}
     * takes it, without pressing anything.
     *
     * @param source - The input source.
     * @returns Whether it points at the open menu.
     */
    pointsAt(source) {
        return this.open && !source.hand && !!this.pointedAt(source);
    }
    /**
     * Takes a select that starts on a row of the open menu, pressing it. A hand's select is left
     * alone: its fingertip pokes instead.
     *
     * @param source - The input source whose select starts.
     * @returns True when the menu took the select.
     */
    select(source) {
        if (!this.open || source.hand)
            return false;
        const quad = this.pointedAt(source);
        if (!quad)
            return false;
        // a second select while one is held is taken, and does nothing, as is one on a stepper's
        // greyed half
        const side = this.sideOf(quad);
        const stepper = this.itemOf(quad)?.stepper;
        if (!this.press && !(stepper && !stepper.can(side)))
            this.startPress(source, quad, side);
        return true;
    }
    destroy() {
        this.cancelPress();
        for (const handle of this.handles)
            handle.off();
        for (const quad of [...this.rows, ...this.cursors]) {
            quad.material.destroy();
            quad.texture.destroy();
        }
        this.container.destroy();
        void this.audio?.close().catch(() => {
            /* already closed */
        });
        this.audio = null;
    }
    createQuad(width, height) {
        return createQuad(this.app, this.container, width, height, PIXELS$1);
    }
    // the point in the quad's space, its plane at y = 0, its front at y > 0 and its size 1 across
    // in x and z; y is in meters at real size
    toQuad(quad, point, out) {
        inverse$2.copy(quad.entity.getWorldTransform()).invert();
        return inverse$2.transformPoint(point, out);
    }
    // whether the ray meets a row, from its front
    hits(quad) {
        inverse$2.copy(quad.entity.getWorldTransform()).invert();
        const origin = inverse$2.transformPoint(rayOrigin, localOrigin);
        const direction = inverse$2.transformVector(rayDirection, localDirection);
        if (origin.y <= 0 || direction.y >= 0)
            return false;
        const t = -origin.y / direction.y;
        const x = origin.x + direction.x * t;
        if (Math.abs(x) > 0.5 || Math.abs(origin.z + direction.z * t) > 0.5)
            return false;
        this.hitX = x;
        return true;
    }
    itemOf(quad) {
        const index = this.rows.indexOf(quad);
        return index >= 0 ? this.items[index] : null;
    }
    // the half of a stepper's row the last hit was on, just after it was found
    sideOf(quad) {
        if (!this.itemOf(quad)?.stepper)
            return 0;
        return this.hitX < 0 ? -1 : 1;
    }
    // the row of the open menu the input source's ray points at
    pointedAt(source) {
        if (!this.open)
            return null;
        rayOrigin.copy(source.getOrigin());
        rayDirection.copy(source.getDirection());
        return this.rows.find((row) => row.entity.enabled && this.hits(row)) ?? null;
    }
    // closed at once, on the main page, as a session starts and ends. Closing the hand keeps the
    // page, so a submenu is where it was when the hand opens again
    hide() {
        this.setOpen(false);
        this.openness = 0;
        this.page = 0;
        this.anchor = null;
        this.toggleWasDown = false;
        for (const row of this.rows)
            row.entity.enabled = false;
        for (const cursor of this.cursors)
            cursor.entity.enabled = false;
    }
    setOpen(open) {
        if (open === this.open)
            return;
        this.cancelPress();
        this.open = open;
        this.hovered = null;
        this.hoveredSide = 0;
        this.flash = null;
        if (open) {
            this.items.forEach((item, i) => this.drawRow(i));
            // shown where its anchor is, rather than flying there from where it was last
            if (this.anchor && this.anchorPose(this.anchor)) {
                this.container.setPosition(position$2);
                this.container.setRotation(rotation$3);
            }
        }
    }
    // shows another page in the menu's place, its rows dropping in as on opening
    setPage(page) {
        this.page = page;
        this.openness = 0;
        this.hovered = null;
        this.hoveredSide = 0;
        this.flash = null;
        this.items.forEach((item, i) => {
            if (this.pageOf[i] === page)
                this.drawRow(i);
        });
    }
    // whether a row is shown: on the page shown, and visible
    showing(index) {
        return this.pageOf[index] === this.page && (this.items[index].visible?.() ?? true);
    }
    startPress(source, quad, side) {
        const release = () => this.endPress();
        source.once('selectend', release);
        this.press = { source, quad, side, over: true, release };
        this.feedback(source);
        this.drawRow(this.rows.indexOf(quad));
    }
    // a select ending: runs what it pressed if it ended there. The ray flicks as a pinch lets go,
    // so where it was on the last frame decides
    endPress() {
        const { press } = this;
        if (!press)
            return;
        this.press = null;
        press.source.off('selectend', press.release);
        this.drawRow(this.rows.indexOf(press.quad));
        if (press.over)
            this.run(this.rows.indexOf(press.quad), press.side);
    }
    cancelPress() {
        if (this.press)
            this.press.over = false;
        this.endPress();
    }
    // runs a row. The label is redrawn at once, as the action can change it without moving a
    // switch's knob (the sharpen cycle)
    run(index, side) {
        const item = this.items[index];
        const page = this.submenuPage.get(item);
        if (page !== undefined) {
            this.setPage(page);
            return;
        }
        if (item.stepper) {
            item.stepper.step(side);
        }
        else {
            item.action?.();
        }
        if (this.open)
            this.drawRow(index);
    }
    // a click, and a pulse of a controller's haptics
    feedback(source) {
        const actuator = source.gamepad?.hapticActuators?.[0];
        actuator?.pulse(PULSE_STRENGTH, PULSE_MS).catch(() => {
            /* no haptics */
        });
        try {
            this.audio ??= new AudioContext();
        }
        catch {
            return;
        }
        const { audio } = this;
        if (audio.state === 'suspended') {
            audio.resume().catch(() => {
                /* not allowed yet */
            });
        }
        const t = audio.currentTime;
        const tone = audio.createOscillator();
        tone.frequency.setValueAtTime(CLICK_PITCH, t);
        tone.frequency.exponentialRampToValueAtTime(CLICK_DROP, t + CLICK_TIME);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(CLICK_GAIN, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + CLICK_TIME);
        tone.connect(gain).connect(audio.destination);
        tone.start(t);
        tone.stop(t + CLICK_TIME);
    }
    update(dt) {
        if (!this.app.xr.active)
            return;
        this.time += dt;
        this.updateAnchor();
        this.follow(dt);
        this.updateHover();
        this.updateCursors();
        this.updatePress();
        this.animate(dt);
    }
    // the rig's scale, which the menu takes
    get scale() {
        return this.camera.parent?.getScale().x ?? 1;
    }
    // the left hand or controller when it is in use, else the other: a hand that has lost tracking
    // stays an input source, and would keep the menu closed on the other
    preferred() {
        const usable = this.app.xr.input.inputSources.filter((source) => source.handedness !== 'none' && (!source.hand || source.hand.tracking));
        return usable.find((source) => source.handedness === 'left') ?? usable[0] ?? null;
    }
    // opens the menu on an open palm facing the eyes, or on a controller's toggle button
    updateAnchor() {
        const source = this.preferred();
        if (source !== this.anchor) {
            this.anchor = source;
            this.toggleWasDown = false;
            this.setOpen(false);
        }
        if (!source)
            return;
        if (source.hand) {
            this.setOpen(this.palmFacing(source));
            return;
        }
        const down = !!source.gamepad?.buttons[TOGGLE_BUTTON]?.pressed;
        if (down && !this.toggleWasDown)
            this.setOpen(!this.open);
        this.toggleWasDown = down;
    }
    // the palm's normal into `normal`, out of the palm, or false when the hand is not tracked
    palmNormal(source) {
        const hand = source.hand;
        if (!hand?.tracking)
            return false;
        const middle = hand.getJointById('middle-finger-metacarpal');
        const index = hand.getJointById('index-finger-metacarpal');
        const pinky = hand.getJointById('pinky-finger-metacarpal');
        if (!middle || !index || !pinky)
            return false;
        along.sub2(middle.getPosition(), hand.wrist.getPosition());
        across$1.sub2(pinky.getPosition(), index.getPosition());
        normal.cross(along, across$1).normalize();
        if (source.handedness === 'left')
            normal.mulScalar(-1);
        return true;
    }
    palmFacing(source) {
        const hand = source.hand;
        if (!hand?.tracking)
            return false;
        const reach = FINGER_REACH * this.scale;
        let open = 0;
        for (const finger of FINGERS) {
            const tip = hand.getJointById(`${finger}-finger-tip`);
            const knuckle = hand.getJointById(`${finger}-finger-metacarpal`);
            if (tip && knuckle && tip.getPosition().distance(knuckle.getPosition()) > reach)
                open++;
        }
        if (open < FINGERS_OPEN || !this.palmNormal(source))
            return false;
        return normal.dot(this.camera.forward) < -0.6;
    }
    // where the menu goes for its anchor, into `position` and `rotation`: out from the middle of
    // a palm, or towards the eyes from a controller, facing the eyes either way
    anchorPose(source) {
        const scale = this.scale;
        const hand = source.hand;
        if (hand) {
            const knuckle = hand.getJointById('middle-finger-metacarpal');
            const proximal = hand.getJointById('middle-finger-phalanx-proximal');
            if (!knuckle || !proximal || !this.palmNormal(source))
                return false;
            position$2.lerp(knuckle.getPosition(), proximal.getPosition(), 0.5);
            position$2.add(target$1.copy(normal).mulScalar(PALM_OFFSET * scale));
        }
        else {
            if (!source.grip)
                return false;
            position$2.copy(source.getPosition());
            toEyes.sub2(this.camera.getPosition(), position$2);
            if (toEyes.lengthSq() > 1e-6)
                position$2.add(toEyes.normalize().mulScalar(CONTROLLER_OFFSET * scale));
        }
        toEyes.sub2(this.camera.getPosition(), position$2);
        if (toEyes.lengthSq() > 1e-6) {
            toEyes.normalize();
            const yaw = Math.atan2(toEyes.x, toEyes.z) * (180 / Math.PI);
            const pitch = -Math.asin(toEyes.y) * (180 / Math.PI);
            rotation$3.setFromEulerAngles(pitch, yaw, 0);
        }
        return true;
    }
    // the container eases towards its anchor while the menu shows, at the rig's scale
    follow(dt) {
        if ((!this.open && this.openness <= 0) || !this.anchor || !this.anchorPose(this.anchor))
            return;
        const { container } = this;
        const t = Math.min(1, FOLLOW_SPEED * dt);
        container.setPosition(target$1.lerp(container.getPosition(), position$2, t));
        container.setRotation(rotation$3.slerp(container.getRotation(), rotation$3, t));
        const s = this.scale;
        container.setLocalScale(s, s, s);
    }
    // whether a source's ray points at the menu: a controller's
    pointing(source) {
        return source.targetRayMode === 'tracked-pointer' && !source.hand;
    }
    // controllers' rays, and the other hand's fingertip, highlight the row they are on; the
    // fingertip presses it
    updateHover() {
        let hovered = null;
        let side = 0;
        if (this.open) {
            for (const source of this.app.xr.input.inputSources) {
                if (!this.pointing(source))
                    continue;
                const quad = this.pointedAt(source);
                if (quad) {
                    hovered = quad;
                    side = this.sideOf(quad);
                }
            }
            if (!hovered && this.anchor?.hand) {
                const poked = this.poke(this.anchor);
                if (poked) {
                    hovered = poked;
                    side = this.sideOf(poked);
                }
            }
        }
        if (this.flash && this.time >= this.flashUntil) {
            const flashed = this.flash;
            this.flash = null;
            this.drawRow(this.rows.indexOf(flashed));
        }
        if (hovered !== this.hovered || side !== this.hoveredSide) {
            const previous = this.hovered;
            this.hovered = hovered;
            this.hoveredSide = side;
            if (previous && previous !== hovered)
                this.drawRow(this.rows.indexOf(previous));
            if (hovered)
                this.drawRow(this.rows.indexOf(hovered));
        }
    }
    // the row the other hand's index fingertip is on, pressing it once it reaches it
    poke(anchor) {
        const poking = this.app.xr.input.inputSources.find((source) => source !== anchor && source.hand?.tracking);
        const tip = poking?.hand.getJointById('index-finger-tip');
        if (!poking || !tip) {
            this.pokeReady = true;
            return null;
        }
        // the next press waits for the fingertip to be back in front of the menu's plane: one pushed
        // through a row and drawn back out would otherwise press it again on the way
        inverse$2.copy(this.container.getWorldTransform()).invert();
        if (inverse$2.transformPoint(tip.getPosition(), localDirection).z > POKE_RELEASE)
            this.pokeReady = true;
        let quad = null;
        let depth = Infinity;
        for (const row of this.rows) {
            if (!row.entity.enabled)
                continue;
            const local = this.toQuad(row, tip.getPosition(), localOrigin);
            if (Math.abs(local.x) > 0.5 || Math.abs(local.z) > 0.5)
                continue;
            if (local.y > POKE_HOVER || local.y < -0.03 || local.y >= depth)
                continue;
            quad = row;
            depth = local.y;
            this.hitX = local.x;
        }
        if (!quad)
            return null;
        if (depth < POKE_PRESS && this.pokeReady && this.time - this.pokeTime >= POKE_COOLDOWN) {
            this.pokeReady = false;
            this.pokeTime = this.time;
            const side = this.sideOf(quad);
            const stepper = this.itemOf(quad)?.stepper;
            if (!(stepper && !stepper.can(side))) {
                this.feedback(poking);
                this.flash = quad;
                this.flashUntil = this.time + POKE_FLASH;
                this.run(this.rows.indexOf(quad), side);
            }
        }
        return quad;
    }
    // a dot where each controller's ray meets the menu's plane near the column, while it is open:
    // without it a ray gives no sign of where it points
    updateCursors() {
        let used = 0;
        if (this.open) {
            inverse$2.copy(this.container.getWorldTransform()).invert();
            for (const source of this.app.xr.input.inputSources) {
                if (used >= this.cursors.length)
                    break;
                if (!this.pointing(source))
                    continue;
                const origin = inverse$2.transformPoint(source.getOrigin(), localOrigin);
                const direction = inverse$2.transformVector(source.getDirection(), localDirection);
                if (direction.z >= 0 || origin.z <= 0)
                    continue;
                const t = -origin.z / direction.z;
                const x = origin.x + direction.x * t;
                const y = origin.y + direction.y * t;
                if (Math.hypot(x, y) > CURSOR_REACH)
                    continue;
                const cursor = this.cursors[used++];
                cursor.entity.enabled = true;
                // a touch in front of the rows
                cursor.entity.setLocalPosition(x, y, 0.001);
            }
        }
        for (let i = used; i < this.cursors.length; i++)
            this.cursors[i].entity.enabled = false;
    }
    // whether the press is still on its row; a source gone without ending its select cancels it
    updatePress() {
        const { press } = this;
        if (!press)
            return;
        if (!this.app.xr.input.inputSources.includes(press.source)) {
            this.cancelPress();
            return;
        }
        const over = this.pointedAt(press.source) === press.quad && this.sideOf(press.quad) === press.side;
        if (over !== press.over) {
            press.over = over;
            this.drawRow(this.rows.indexOf(press.quad));
        }
    }
    animate(dt) {
        // the column: each shown row ROW_TIME after the one above it starts, closing from the bottom
        const shown = this.items.filter((_, i) => this.showing(i)).length;
        const total = ROW_TIME + STAGGER * Math.max(shown - 1, 0);
        this.openness = approach$1(this.openness, this.open ? 1 : 0, dt / total);
        let k = 0;
        let y = 0.5 * (shown * ROW_HEIGHT$1 + Math.max(shown - 1, 0) * ROW_GAP$1);
        this.items.forEach((item, i) => {
            const row = this.rows[i];
            const visible = this.showing(i);
            const t = visible ? Math.min(Math.max((this.openness * total - k * STAGGER) / ROW_TIME, 0), 1) : 0;
            const e = ease(t);
            row.entity.enabled = t > 0;
            // a switch's knob, set at once while the row is hidden
            if (item.checked) {
                const goal = item.checked() ? 1 : 0;
                const knob = row.entity.enabled ? approach$1(this.knobs[i], goal, dt / KNOB_TIME) : goal;
                if (knob !== this.knobs[i]) {
                    this.knobs[i] = knob;
                    if (row.entity.enabled)
                        this.drawRow(i);
                }
            }
            if (visible) {
                if (row.entity.enabled) {
                    row.entity.setLocalPosition(0, y - ROW_HEIGHT$1 * 0.5 + (1 - e) * DROP, 0);
                    const s = lerp(ROW_GROW, 1, e) * this.pressScale(row);
                    row.entity.setLocalScale(ROW_WIDTH * s, 1, ROW_HEIGHT$1 * s);
                    if (e !== this.shown[i]) {
                        this.shown[i] = e;
                        row.material.opacity = e;
                        row.material.update();
                    }
                }
                y -= ROW_HEIGHT$1 + ROW_GAP$1;
                k++;
            }
        });
    }
    pressed(quad) {
        return (this.press?.quad === quad && this.press.over) || this.flash === quad;
    }
    pressScale(quad) {
        return this.pressed(quad) ? PRESS_SCALE : 1;
    }
    fill(quad, normalFill) {
        if (this.pressed(quad))
            return GLASS_PRESS;
        return this.hovered === quad ? GLASS_HOVER : normalFill;
    }
    drawRow(index) {
        const row = this.rows[index];
        const item = this.items[index];
        if (item.stepper) {
            this.drawStepper(row, item, item.stepper);
            return;
        }
        const { canvas } = row;
        const ctx = canvas.getContext('2d');
        const { width, height } = canvas;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = this.fill(row, GLASS);
        roundRect(ctx, 1, 1, width - 2, height - 2, height * 0.3);
        // the label, made smaller where it would run into the switch or off the row
        const w = height * 0.8;
        const x = width - height * 0.3 - w;
        const left = height * 0.36;
        const room = item.checked ? x - height * 0.2 - left : width - 2 * left;
        const label = item.label();
        const font = (size) => `500 ${size}px -apple-system, system-ui, sans-serif`;
        const size = Math.round(height * 0.36);
        ctx.font = font(size);
        const measured = ctx.measureText(label).width;
        if (measured > room)
            ctx.font = font(Math.floor((size * room) / measured));
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, left, height / 2);
        if (item.checked) {
            // a switch at the end, its track blending to green as the knob slides across
            const k = ease(this.knobs[index]);
            const h = height * 0.44;
            const y = (height - h) / 2;
            ctx.fillStyle = OFF;
            roundRect(ctx, x, y, w, h, h / 2);
            ctx.globalAlpha = k;
            ctx.fillStyle = ON;
            roundRect(ctx, x, y, w, h, h / 2);
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(lerp(x + h / 2, x + w - h / 2, k), height / 2, h * 0.4, 0, Math.PI * 2);
            ctx.fill();
        }
        this.upload(row);
    }
    // the label centred between two arrows, the hovered or pressed half lit, an arrow that cannot
    // step greyed out
    drawStepper(row, item, stepper) {
        const { canvas } = row;
        const ctx = canvas.getContext('2d');
        const { width, height } = canvas;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = GLASS;
        roundRect(ctx, 1, 1, width - 2, height - 2, height * 0.3);
        const pressed = this.press?.quad === row && this.press.over ? this.press.side : this.flash === row ? this.hoveredSide : 0;
        const lit = pressed || (this.hovered === row ? this.hoveredSide : 0);
        if (lit && stepper.can(lit)) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(1, 1, width - 2, height - 2, height * 0.3);
            ctx.clip();
            ctx.fillStyle = pressed ? GLASS_PRESS : GLASS_HOVER;
            ctx.fillRect(lit < 0 ? 0 : width / 2, 0, width / 2, height);
            ctx.restore();
        }
        // the arrows, chevrons pointing out from the label
        const inset = height * 0.45;
        const reach = height * 0.09;
        const rise = height * 0.15;
        ctx.lineWidth = height * 0.06;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const direction of [-1, 1]) {
            const tip = direction < 0 ? inset : width - inset;
            ctx.strokeStyle = stepper.can(direction) ? '#ffffff' : OFF;
            ctx.beginPath();
            ctx.moveTo(tip - direction * reach, height / 2 - rise);
            ctx.lineTo(tip, height / 2);
            ctx.lineTo(tip - direction * reach, height / 2 + rise);
            ctx.stroke();
        }
        // the label, made smaller where it would run into the arrows
        const room = width - 2 * (inset + height * 0.35);
        const label = item.label();
        const font = (size) => `500 ${size}px -apple-system, system-ui, sans-serif`;
        const size = Math.round(height * 0.36);
        ctx.font = font(size);
        const measured = ctx.measureText(label).width;
        if (measured > room)
            ctx.font = font(Math.floor((size * room) / measured));
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, width / 2, height / 2);
        ctx.textAlign = 'start';
        this.upload(row);
    }
    // a white dot with a dark rim
    drawCursor(quad) {
        const { canvas } = quad;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const r = canvas.width * 0.5;
        ctx.beginPath();
        ctx.arc(r, r, r * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 22, 28, 0.9)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r, r, r * 0.6, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        this.upload(quad);
    }
    upload(quad) {
        uploadQuad(quad);
    }
}


// Placing the splat in AR, as the teleport moves the user in VR: a select held (a pinch, a trigger)
// draws a thin ray from that hand or controller, and a ring where it meets a surface of the room,
// which the browser's hit test finds among the planes and mesh it has of it along the pointer's own
// ray; letting go moves the splat there. On a phone a touch does the same where the finger touches
// the room, and two fingers pinch to scale and twist to turn the splat about its base. Only a surface
// within LEVEL of horizontal (the cosine) takes it, a floor or a table top; letting go with no ring
// leaves it where it is. As the session starts the splat stands on the table in front of the user
// (XrObjectGrab.place), drawn at PREVIEW_ALPHA until its first placing, with a hint, above the ring
// or in front of the eyes, saying what to do. The ring glides to each new hit at SMOOTH (a lerp a
// second), and holds where it is for HOLD seconds without one; the splat glides to where it is placed
// the same way. The ring is RING_SIZE across, RING_LIFT above the surface, and draws over
// everything, as there is no depth of the room
const LEVEL = 0.8;
const PREVIEW_ALPHA = 0.65;
const HOLD = 1;
const RING_SIZE$1 = 0.12;
const RING_LIFT$1 = 0.003;
// the ray from the pointing hand: RAY_WIDTH thick at RAY_OPACITY, and RAY_REACH long while it has
// no surface
const RAY_WIDTH = 0.004;
const RAY_OPACITY = 0.55;
const RAY_REACH = 1.5;
// the hint: HINT_WIDTH by HINT_HEIGHT at HINT_PIXELS per meter, HINT_RISE above the ring, or
// HINT_AHEAD in front of the eyes and HINT_DROP below them; on a phone, where that reads small,
// fixed to the screen instead, HINT_SCREEN_WIDTH of its width across and HINT_SCREEN_LOW of the way
// from its middle to its bottom edge, HINT_SCREEN_AHEAD in front of the camera
const HINT_WIDTH = 0.36;
const HINT_HEIGHT = 0.05;
const HINT_PIXELS = 4000;
const HINT_RISE = 0.09;
const HINT_AHEAD = 0.8;
const HINT_DROP = 0.2;
const HINT_SCREEN_WIDTH = 0.9;
const HINT_SCREEN_LOW = 0.7;
const HINT_SCREEN_AHEAD = 0.3;
// The preview's fade: a quad over the whole view, given in clip space so it covers each eye's,
// which multiplies what is drawn by the fade, colour and alpha alike, as the frame is premultiplied
// and its alpha is what shows the room through. Drawn in FADE_DRAW_BUCKET, after the splats (127,
// either renderer's) and before XR's overlays (0, the ring, the hint, the menu), which stay solid
const FADE_DRAW_BUCKET = 64;
const ringVertexGLSL = /* glsl */ `
    attribute vec3 vertex_position;
    attribute vec2 aUv0;

    uniform mat4 matrix_model;
    uniform mat4 matrix_viewProjection;

    varying vec2 uv0;

    void main(void) {
        gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
        uv0 = aUv0;
    }
`;
const ringVertexWGSL = /* wgsl */ `
    attribute vertex_position: vec3f;
    attribute aUv0: vec2f;

    uniform matrix_model: mat4x4f;
    uniform matrix_viewProjection: mat4x4f;

    varying uv0: vec2f;

    @vertex
    fn vertexMain(input: VertexInput) -> VertexOutput {
        var output: VertexOutput;
        output.position = uniform.matrix_viewProjection * uniform.matrix_model * vec4f(input.vertex_position, 1.0);
        output.uv0 = input.aUv0;
        return output;
    }
`;
// a band near the edge, and a faint fill inside it
const ringFragmentGLSL = /* glsl */ `
    varying vec2 uv0;

    void main(void) {
        float r = length(uv0 * 2.0 - 1.0);
        float aa = fwidth(r);
        float band = smoothstep(0.72 - aa, 0.72, r) * (1.0 - smoothstep(0.95 - aa, 0.95, r));
        float fill = 0.15 * (1.0 - smoothstep(0.0, 0.72, r));
        gl_FragColor = vec4(vec3(0.95), max(0.85 * band, fill));
    }
`;
const ringFragmentWGSL = /* wgsl */ `
    varying uv0: vec2f;

    @fragment
    fn fragmentMain(input: FragmentInput) -> FragmentOutput {
        var output: FragmentOutput;
        let r = length(input.uv0 * 2.0 - vec2f(1.0));
        let aa = fwidth(r);
        let band = smoothstep(0.72 - aa, 0.72, r) * (1.0 - smoothstep(0.95 - aa, 0.95, r));
        let fill = 0.15 * (1.0 - smoothstep(0.0, 0.72, r));
        output.color = vec4f(vec3f(0.95), max(0.85 * band, fill));
        return output;
    }
`;
// the engine's plane spans -0.5 to 0.5 in x and z, which twice over is the whole clip space
const fadeVertexGLSL = /* glsl */ `
    attribute vec3 vertex_position;

    void main(void) {
        gl_Position = vec4(vertex_position.x * 2.0, vertex_position.z * 2.0, 0.0, 1.0);
    }
`;
const fadeVertexWGSL = /* wgsl */ `
    attribute vertex_position: vec3f;

    @vertex
    fn vertexMain(input: VertexInput) -> VertexOutput {
        var output: VertexOutput;
        output.position = vec4f(input.vertex_position.x * 2.0, input.vertex_position.z * 2.0, 0.0, 1.0);
        return output;
    }
`;
const fadeFragmentGLSL = /* glsl */ `
    uniform float uFade;

    void main(void) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, uFade);
    }
`;
const fadeFragmentWGSL = /* wgsl */ `
    uniform uFade: f32;

    @fragment
    fn fragmentMain(input: FragmentInput) -> FragmentOutput {
        var output: FragmentOutput;
        output.color = vec4f(0.0, 0.0, 0.0, uniform.uFade);
        return output;
    }
`;
const up$3 = new Vec3();
const point$1 = new Vec3();
const facing = new Vec3();
const turn$2 = new Quat();
const aimed = new Vec3();
const rayStart = new Vec3();
const rayEnd = new Vec3();
/**
 * Places the splat on a surface of the room in AR until the user selects: where a hand or
 * controller points, in a headset, or where a finger touches, on a phone.
 */
class XrArPlacement {
    app;
    rig;
    camera;
    grab;
    claimed;
    hintText;
    ring;
    ringMaterial;
    ray;
    rayMaterial;
    fade;
    fadeMaterial;
    // the hint, on a holder turned to face the eyes, and the text it was drawn with
    hintHolder;
    hint;
    hintDrawn = '';
    // whether an AR session places the splat, and whether it has been placed yet
    active = false;
    placed = false;
    // A phone's touches: the hit test of the screen's transient inputs (null while it is requested),
    // and each touch's last level hit, in the session's space, with its age; the touches held, the
    // one placing, and the two pinching and twisting, with their spread and heading on the screen
    // as the second came down
    source = null;
    touches = new Map();
    held = new Set();
    placingTouch = null;
    pinch = null;
    pinchSpread = 0;
    pinchHeading = 0;
    // the headset's pointers, and the one whose select is held, aiming
    pointers = new Map();
    aiming = null;
    // where the ring is, in the world, once it has shown this aim
    ringAt = new Vec3();
    ringFound = false;
    // where the splat's base is gliding from and to
    baseAt = new Vec3();
    goal = new Vec3();
    gliding = false;
    released = false;
    // the hit tests asked for and not yet answered, and the placing's number, so an answer to an
    // earlier session's counts for nothing; and the wait for the session's hit test to be confirmed
    asking = 0;
    generation = 0;
    waiting = null;
    handles;
    /**
     * @param app - The application.
     * @param rig - The camera's parent, whose space the hit test reports in.
     * @param camera - The camera, the user's eyes.
     * @param grab - The splat's grab, which stands it on the surface.
     * @param claimed - Whether a select belongs to something else (the system, the menu).
     * @param hintText - The hint's text, in the user's language, for what places: hands,
     * controllers or a phone's screen.
     */
    constructor(app, rig, camera, grab, claimed, hintText) {
        this.app = app;
        this.rig = rig;
        this.camera = camera;
        this.grab = grab;
        this.claimed = claimed;
        this.hintText = hintText;
        this.ringMaterial = new ShaderMaterial({
            uniqueName: 'sse-xr-ar-placement-ring',
            vertexGLSL: ringVertexGLSL,
            fragmentGLSL: ringFragmentGLSL,
            vertexWGSL: ringVertexWGSL,
            fragmentWGSL: ringFragmentWGSL,
            attributes: {
                vertex_position: SEMANTIC_POSITION,
                aUv0: SEMANTIC_TEXCOORD0
            }
        });
        this.ringMaterial.blendType = BLEND_NORMAL;
        this.ringMaterial.cull = CULLFACE_NONE;
        this.ringMaterial.depthTest = false;
        this.ringMaterial.depthWrite = false;
        this.ringMaterial.update();
        this.ring = new Entity('XrArPlacementRing', app);
        this.ring.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false });
        this.ring.render.material = this.ringMaterial;
        for (const meshInstance of this.ring.render.meshInstances)
            meshInstance.drawBucket = XR_OVERLAY_DRAW_BUCKET;
        this.ring.setLocalScale(RING_SIZE$1, 1, RING_SIZE$1);
        this.ring.enabled = false;
        app.root.addChild(this.ring);
        // the pointing ray, painted over the scene like the ring
        this.rayMaterial = new StandardMaterial();
        this.rayMaterial.useLighting = false;
        this.rayMaterial.useSkybox = false;
        this.rayMaterial.useFog = false;
        this.rayMaterial.useTonemap = false;
        this.rayMaterial.diffuse.set(0, 0, 0);
        this.rayMaterial.emissive.set(0.95, 0.95, 0.95);
        this.rayMaterial.opacity = RAY_OPACITY;
        this.rayMaterial.blendType = BLEND_NORMAL;
        this.rayMaterial.depthTest = false;
        this.rayMaterial.depthWrite = false;
        this.rayMaterial.update();
        this.ray = new Entity('XrArPlacementRay', app);
        this.ray.addComponent('render', { type: 'cylinder', castShadows: false, receiveShadows: false });
        this.ray.render.material = this.rayMaterial;
        for (const meshInstance of this.ray.render.meshInstances)
            meshInstance.drawBucket = XR_OVERLAY_DRAW_BUCKET;
        this.ray.enabled = false;
        app.root.addChild(this.ray);
        this.fadeMaterial = new ShaderMaterial({
            uniqueName: 'sse-xr-ar-placement-fade',
            vertexGLSL: fadeVertexGLSL,
            fragmentGLSL: fadeFragmentGLSL,
            vertexWGSL: fadeVertexWGSL,
            fragmentWGSL: fadeFragmentWGSL,
            attributes: { vertex_position: SEMANTIC_POSITION }
        });
        this.fadeMaterial.blendState = new BlendState(true, BLENDEQUATION_ADD, BLENDMODE_ZERO, BLENDMODE_SRC_ALPHA, BLENDEQUATION_ADD, BLENDMODE_ZERO, BLENDMODE_SRC_ALPHA);
        this.fadeMaterial.cull = CULLFACE_NONE;
        this.fadeMaterial.depthTest = false;
        this.fadeMaterial.depthWrite = false;
        this.fadeMaterial.update();
        this.fade = new Entity('XrArPlacementFade', app);
        this.fade.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false });
        this.fade.render.material = this.fadeMaterial;
        for (const meshInstance of this.fade.render.meshInstances) {
            meshInstance.drawBucket = FADE_DRAW_BUCKET;
            // it covers the view wherever the camera looks
            meshInstance.cull = false;
        }
        this.fade.enabled = false;
        app.root.addChild(this.fade);
        this.hintHolder = new Entity('XrArPlacementHint', app);
        app.root.addChild(this.hintHolder);
        this.hint = createQuad(app, this.hintHolder, HINT_WIDTH, HINT_HEIGHT, HINT_PIXELS);
        // A held select aims with its pointer, and letting go places where the ring is. On a phone,
        // a touch does the same where the finger touches, and a second finger pinches and twists
        // instead, scaling and turning the splat about its base until one of them lifts
        const onSelectStart = (source) => {
            if (!this.active || this.claimed(source))
                return;
            const pointer = this.pointers.get(source);
            if (pointer) {
                this.aiming = pointer;
                this.ringFound = false;
                return;
            }
            if (source.targetRayMode !== 'screen')
                return;
            this.held.add(source);
            if (this.held.size === 1) {
                this.placingTouch = source;
                this.ringFound = false;
            }
            else if (this.held.size === 2 && !this.pinch) {
                this.placingTouch = null;
                const [a, b] = this.held;
                this.startPinch(a, b);
            }
        };
        const onSelectEnd = (source) => {
            if (!this.active)
                return;
            const pointer = this.pointers.get(source);
            if (pointer) {
                if (pointer !== this.aiming)
                    return;
                this.aiming = null;
                if (this.ring.enabled)
                    this.placeAt(this.ringAt);
                this.ring.enabled = false;
                this.ray.enabled = false;
                return;
            }
            this.releaseTouch(source, true);
        };
        const onAdd = (source) => {
            if (this.active)
                this.addPointer(source);
        };
        const onRemove = (source) => {
            this.removePointer(source);
            this.releaseTouch(source, false);
        };
        const { input } = app.xr;
        input.on('selectstart', onSelectStart);
        input.on('selectend', onSelectEnd);
        input.on('add', onAdd);
        input.on('remove', onRemove);
        this.handles = [
            app.on('update', (dt) => this.update(dt)),
            app.xr.on('update', (frame) => this.readPointers(frame)),
            {
                off: () => {
                    input.off('selectstart', onSelectStart);
                    input.off('selectend', onSelectEnd);
                    input.off('add', onAdd);
                    input.off('remove', onRemove);
                }
            }
        ];
    }
    /**
     * Starts an AR session's placing, the splat standing where the session put it, faint, until it
     * is first placed. Again (the menu's reset), it is faint again. A session without a hit test
     * leaves it solid where it is: one whose hit test is not confirmed yet starts once it is, and
     * where no hit test can be made, of the screen's touches or any pointer's, it is solid again.
     */
    start() {
        const { hitTest } = this.app.xr;
        if (this.released || !hitTest.supported)
            return;
        // the browser has hit tests, but the session's is confirmed once it starts, or never (the
        // feature not granted)
        if (!hitTest.available) {
            this.waiting ??= hitTest.once('available', () => {
                this.waiting = null;
                if (this.app.xr.active)
                    this.start();
            });
            return;
        }
        // placing under way whose hit tests have all failed has nowhere to place: it stays solid
        if (this.active && this.asking === 0 && !this.hasHitTest())
            return;
        this.placed = false;
        this.gliding = false;
        this.aiming = null;
        this.setFade(PREVIEW_ALPHA);
        if (this.active)
            return;
        this.active = true;
        this.generation++;
        this.asking = 0;
        for (const source of this.app.xr.input.inputSources)
            this.addPointer(source);
        this.requestTouches([XRTRACKABLE_PLANE, XRTRACKABLE_MESH]);
    }
    /** Where the splat was last placed on a surface of the room, in the world, or null before it is. */
    get surface() {
        return this.active && this.placed ? this.goal : null;
    }
    /** Ends placing as the session ends, leaving the splat where it stands, solid. */
    stop() {
        this.active = false;
        this.waiting?.off();
        this.waiting = null;
        this.aiming = null;
        this.gliding = false;
        this.ring.enabled = false;
        this.ray.enabled = false;
        this.hint.entity.enabled = false;
        this.fade.enabled = false;
        this.source?.remove();
        this.source = null;
        this.touches.clear();
        this.held.clear();
        this.placingTouch = null;
        this.pinch = null;
        for (const source of [...this.pointers.keys()])
            this.removePointer(source);
    }
    destroy() {
        this.released = true;
        this.stop();
        for (const handle of this.handles)
            handle.off();
        this.ring.destroy();
        this.ringMaterial.destroy();
        this.ray.destroy();
        this.rayMaterial.destroy();
        this.fade.destroy();
        this.fadeMaterial.destroy();
        this.hintHolder.destroy();
        this.hint.material.destroy();
        this.hint.texture.destroy();
    }
    setFade(value) {
        this.fadeMaterial.setParameter('uFade', value);
        this.fade.enabled = true;
    }
    // a hit test answered, made or not: once none is left to answer and none was made, there is
    // nowhere to place the splat, so it stands solid where it is
    answered(generation) {
        if (generation !== this.generation)
            return;
        this.asking--;
        if (this.asking === 0 && this.active && !this.hasHitTest())
            this.fade.enabled = false;
    }
    // whether a hit test was made: the screen's touches', or a pointer's
    hasHitTest() {
        return !!this.source || [...this.pointers.values()].some((pointer) => !!pointer.test);
    }
    // glides the splat's base to a point, solid from now on
    placeAt(target) {
        this.grab.basePoint(this.baseAt);
        this.goal.copy(target);
        this.gliding = true;
        this.placed = true;
        this.fade.enabled = false;
        this.hint.entity.enabled = false;
    }
    // starts a hand's or controller's hit test from its own ray, against planes alone where the
    // room's mesh is not offered
    addPointer(source) {
        if (source.targetRayMode !== 'tracked-pointer' || this.pointers.has(source))
            return;
        const space = source.inputSource.targetRaySpace;
        const pointer = {
            space,
            test: null,
            origin: new Vec3(),
            direction: new Vec3(),
            posed: false,
            hit: new Vec3(),
            age: Infinity,
            cancelled: false
        };
        this.pointers.set(source, pointer);
        const session = this.app.xr.session;
        const request = session?.requestHitTestSource?.bind(session);
        if (!request)
            return;
        const { generation } = this;
        this.asking++;
        request({ space, entityTypes: [XRTRACKABLE_PLANE, XRTRACKABLE_MESH] })
            .catch(() => request({ space, entityTypes: [XRTRACKABLE_PLANE] }))
            .then((test) => {
            if (pointer.cancelled)
                test.cancel();
            else
                pointer.test = test;
            this.answered(generation);
        })
            .catch(() => {
            // this pointer has no hit test; the others, or the view's, place
            this.answered(generation);
        });
    }
    removePointer(source) {
        const pointer = this.pointers.get(source);
        if (!pointer)
            return;
        pointer.cancelled = true;
        pointer.test?.cancel();
        this.pointers.delete(source);
    }
    // each pointer's ray and nearest level hit this frame, in the session's space
    readPointers(frame) {
        if (!this.active)
            return;
        const space = this.app.xr._referenceSpace;
        for (const pointer of this.pointers.values()) {
            const ray = frame.getPose(pointer.space, space);
            pointer.posed = !!ray;
            if (ray) {
                const { position: p, orientation: o } = ray.transform;
                pointer.origin.set(p.x, p.y, p.z);
                turn$2.set(o.x, o.y, o.z, o.w).transformVector(Vec3.FORWARD, pointer.direction);
            }
            if (!pointer.test)
                continue;
            const results = frame.getHitTestResults(pointer.test);
            for (const result of results) {
                const pose = result.getPose(space);
                if (!pose)
                    continue;
                const { position: p, orientation: o } = pose.transform;
                turn$2.set(o.x, o.y, o.z, o.w).transformVector(Vec3.UP, up$3);
                if (up$3.y >= LEVEL) {
                    pointer.hit.set(p.x, p.y, p.z);
                    pointer.age = 0;
                }
                break;
            }
        }
    }
    // asks for a hit test from where the screen is touched, against planes alone where the room's
    // mesh is not offered
    requestTouches(entityTypes) {
        const { generation } = this;
        this.asking++;
        this.app.xr.hitTest.start({
            profile: 'generic-touchscreen',
            entityTypes,
            callback: (error, source) => {
                const current = generation === this.generation && this.active && !this.released;
                if (error || !source) {
                    if (entityTypes.length > 1 && current)
                        this.requestTouches([XRTRACKABLE_PLANE]);
                    this.answered(generation);
                    return;
                }
                if (!current) {
                    source.remove();
                    this.answered(generation);
                    return;
                }
                this.source = source;
                this.answered(generation);
                source.on('result', (position, rotation, touch) => {
                    rotation.transformVector(Vec3.UP, up$3);
                    if (up$3.y < LEVEL || !touch)
                        return;
                    let hit = this.touches.get(touch);
                    if (!hit) {
                        hit = { hit: new Vec3(), age: Infinity };
                        this.touches.set(touch, hit);
                    }
                    hit.hit.copy(position);
                    hit.age = 0;
                });
            }
        });
    }
    // a touch lifting: the one placing places where the ring is (when it lifts, not when its input
    // goes), and one of a pinch ends it
    releaseTouch(source, lifted) {
        if (!this.held.delete(source)) {
            this.touches.delete(source);
            return;
        }
        this.touches.delete(source);
        if (this.pinch) {
            if (this.pinch.includes(source))
                this.pinch = null;
            return;
        }
        if (source === this.placingTouch) {
            this.placingTouch = null;
            if (lifted && this.ring.enabled)
                this.placeAt(this.ringAt);
            this.ring.enabled = false;
        }
    }
    // where a touch is on the screen, as its ray's direction from the eyes, in tangents
    screenOf(source, out) {
        turn$2.copy(this.camera.getRotation()).invert().transformVector(source.getDirection(), out);
        const depth = -out.z || 1e-6;
        return out.set(out.x / depth, out.y / depth, 0);
    }
    startPinch(a, b) {
        this.pinch = [a, b];
        this.screenOf(a, rayStart);
        this.screenOf(b, rayEnd);
        aimed.sub2(rayEnd, rayStart);
        this.pinchSpread = Math.max(aimed.length(), 1e-6);
        this.pinchHeading = Math.atan2(aimed.y, aimed.x);
        this.gliding = false;
        this.ring.enabled = false;
        this.grab.startAdjust();
    }
    // the pinch's spread scales the splat, and its twist turns it, as seen from above
    updatePinch() {
        if (!this.pinch)
            return;
        const [a, b] = this.pinch;
        this.screenOf(a, rayStart);
        this.screenOf(b, rayEnd);
        aimed.sub2(rayEnd, rayStart);
        const spread = aimed.length() / this.pinchSpread;
        const heading = Math.atan2(aimed.y, aimed.x);
        let yaw = (heading - this.pinchHeading) % (Math.PI * 2);
        if (yaw > Math.PI)
            yaw -= Math.PI * 2;
        else if (yaw <= -Math.PI)
            yaw += Math.PI * 2;
        this.grab.adjust(spread, yaw);
    }
    update(dt) {
        if (!this.active)
            return;
        for (const pointer of this.pointers.values())
            pointer.age += dt;
        for (const touch of this.touches.values())
            touch.age += dt;
        // the ring: where the aiming pointer, or on a phone the placing touch, meets a surface,
        // held a moment between hits
        let target = null;
        const aiming = this.aiming;
        if (aiming) {
            if (aiming.posed && aiming.age < HOLD)
                target = aiming.hit;
        }
        else if (this.placingTouch) {
            const touch = this.touches.get(this.placingTouch);
            if (touch && touch.age < HOLD)
                target = touch.hit;
        }
        this.updatePinch();
        if (target) {
            this.rig.getWorldTransform().transformPoint(target, point$1);
            if (this.ringFound) {
                this.ringAt.lerp(this.ringAt, point$1, 1 - Math.exp(-10 * dt));
            }
            else {
                this.ringAt.copy(point$1);
                this.ringFound = true;
            }
            this.ring.setPosition(this.ringAt.x, this.ringAt.y + RING_LIFT$1, this.ringAt.z);
        }
        this.ring.enabled = !!target;
        this.placeRay();
        // the splat's base gliding to where it was placed
        if (this.gliding) {
            this.baseAt.lerp(this.baseAt, this.goal, 1 - Math.exp(-10 * dt));
            if (this.baseAt.distance(this.goal) < 1e-3) {
                this.baseAt.copy(this.goal);
                this.gliding = false;
            }
            this.grab.moveTo(this.baseAt);
        }
        if (this.placed)
            this.hint.entity.enabled = false;
        else
            this.placeHint();
    }
    // the ray from the aiming pointer, to the ring where it shows, else RAY_REACH along its aim
    placeRay() {
        const pointer = this.aiming;
        if (!pointer?.posed) {
            this.ray.enabled = false;
            return;
        }
        const rig = this.rig.getWorldTransform();
        rig.transformPoint(pointer.origin, rayStart);
        if (this.ring.enabled) {
            rayEnd.copy(this.ringAt);
        }
        else {
            rig.transformVector(pointer.direction, aimed).normalize();
            rayEnd.copy(aimed).mulScalar(RAY_REACH).add(rayStart);
        }
        aimed.sub2(rayEnd, rayStart);
        const length = aimed.length();
        if (length < 1e-3) {
            this.ray.enabled = false;
            return;
        }
        aimed.mulScalar(1 / length);
        turn$2.setFromDirections(Vec3.UP, aimed);
        this.ray.setRotation(turn$2);
        this.ray.setPosition(point$1.add2(rayStart, rayEnd).mulScalar(0.5));
        this.ray.setLocalScale(RAY_WIDTH, length, RAY_WIDTH);
        this.ray.enabled = true;
    }
    // the hint above the ring, or in front of the eyes before there is one, facing them; on a phone,
    // which has no pointers, on the screen
    placeHint() {
        const view = this.pointers.size === 0 ? this.camera.camera.camera.xrViews?.[0] : undefined;
        if (view) {
            this.placeHintOnScreen(view.projMat.data);
        }
        else {
            this.placeHintInWorld();
        }
        const text = this.hintText(this.placingInput());
        if (text !== this.hintDrawn)
            this.drawHint(text);
        this.hint.entity.enabled = true;
    }
    // what places, for the hint: a phone's screen, which has no pointers, else controllers where
    // any pointer is one, else hands
    placingInput() {
        if (this.pointers.size === 0)
            return 'screen';
        return [...this.pointers.keys()].some((source) => !source.hand) ? 'controller' : 'hand';
    }
    // low in the middle of the screen, a share of its width across: a point of the view's
    // projection at HINT_SCREEN_AHEAD, square to the camera
    placeHintOnScreen(m) {
        const ahead = HINT_SCREEN_AHEAD;
        point$1.set((m[8] * ahead) / m[0], ((m[9] - HINT_SCREEN_LOW) * ahead) / m[5], -ahead);
        this.camera.getWorldTransform().transformPoint(point$1, point$1);
        this.hintHolder.setPosition(point$1);
        this.hintHolder.setRotation(this.camera.getRotation());
        const scale = ((2 * HINT_SCREEN_WIDTH * ahead) / m[0] / HINT_WIDTH) * this.camera.getScale().x;
        this.hintHolder.setLocalScale(scale, scale, scale);
    }
    placeHintInWorld() {
        const eyes = this.camera.getPosition();
        if (this.ring.enabled) {
            point$1.set(this.ringAt.x, this.ringAt.y + HINT_RISE, this.ringAt.z);
        }
        else {
            const { forward } = this.camera;
            facing.set(forward.x, 0, forward.z).normalize();
            point$1.set(eyes.x + facing.x * HINT_AHEAD, eyes.y - HINT_DROP, eyes.z + facing.z * HINT_AHEAD);
        }
        this.hintHolder.setPosition(point$1);
        // its quad faces the holder's +z, so the holder looks away from the eyes
        facing.sub2(point$1, eyes).add(point$1);
        this.hintHolder.lookAt(facing.x, point$1.y, facing.z);
        this.hintHolder.setLocalScale(1, 1, 1);
    }
    drawHint(text) {
        this.hintDrawn = text;
        const { canvas } = this.hint;
        const ctx = canvas.getContext('2d');
        const { width, height } = canvas;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(20, 22, 28, 0.86)';
        ctx.beginPath();
        ctx.roundRect(1, 1, width - 2, height - 2, height * 0.3);
        ctx.fill();
        const font = (size) => `500 ${size}px -apple-system, system-ui, sans-serif`;
        const size = Math.round(height * 0.42);
        ctx.font = font(size);
        const room = width - height;
        const measured = ctx.measureText(text).width;
        if (measured > room)
            ctx.font = font(Math.floor((size * room) / measured));
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, width / 2, height / 2);
        uploadQuad(this.hint);
    }
}

// Below these the hand pair's separation, and its length across the floor (the hands stacked
// vertically), give no spread or heading, which are then held
const EPS_SEPARATION$1 = 1e-3;
const EPS_XZ$1 = 1e-4;
// Changes in the hands' height within HEIGHT_DEAD_ZONE of the grab's (meters), and in their
// separation within SPREAD_DEAD_ZONE of its share (as the engine's XrManipulation), do not scale,
// so the hands drifting while they drag does not, and scaling starts from the bands' edges. Heights
// below MIN_HEIGHT count as it, as the scale divides by them
const HEIGHT_DEAD_ZONE = 0.05;
const SPREAD_DEAD_ZONE$1 = 0.15;
const MIN_HEIGHT = 0.1;
// how small and large the scene can look, which the user's scale is the inverse of
const MIN_SCENE_SCALE = 0.25;
const MAX_SCENE_SCALE = 4;
const left$1 = new Vec3();
const right$4 = new Vec3();
const mid$1 = new Vec3();
const delta$2 = new Vec3();
const grabbed = new Vec3();
const position$1 = new Vec3();
const rigInverse = new Mat4();
// v rotated about the world's Y axis by angle, in place, as an entity yawed by angle rotates it
const rotateY = (v, angle) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const x = v.x * c + v.z * s;
    v.z = -v.x * s + v.z * c;
    v.x = x;
    return v;
};
const wrapPi$2 = (angle) => {
    angle %= Math.PI * 2;
    if (angle > Math.PI)
        return angle - Math.PI * 2;
    if (angle <= -Math.PI)
        return angle + Math.PI * 2;
    return angle;
};
const yawOf = (entity) => {
    const { forward } = entity;
    return Math.atan2(-forward.x, -forward.z);
};
const usable$1 = (source) => source.grip || !!(source.hand?.tracking && source.hand.wrist);
/**
 * Grabbing a scene with both hands (squeezing both controllers' grips, or two fists) moves the user
 * through it rather than moving it, so it stays on its collision. The point between the hands stays
 * in them while the user's feet stay on the floor: dragging moves the user across the floor and
 * swinging the hands turns them. Raising the hands lifts the scene with them, which with the floor
 * underfoot grows it around the user, shrinking them, and spreading the hands grows it too, as the
 * engine's XrManipulation scales objects (lowering or closing the hands grows the user).
 */
class XrGrabMove {
    /** The user's scale, the rig's, relative to real size. */
    scale = 1;
    /** Whether the user moves through the scene this session (a scene in VR; in AR it is held). */
    enabled = true;
    app;
    rig;
    onScale;
    first = null;
    second = null;
    // the grab's start, or the last rebase: the rig's transform, and in its space the hands'
    // midpoint, whose height is above the floor, their heading across it (null when degenerate) and
    // their separation
    rigPosition = new Vec3();
    rigYaw = 0;
    rigScale = 1;
    grabMid = new Vec3();
    grabHeading = null;
    grabDistance = 0;
    // the rig's transform as last set, to notice a teleport or turn during the grab
    setPosition = new Vec3();
    setYaw = 0;
    updating;
    // whether grabs wait, ending any under way: while the splat is held on the fist (XrIceCream),
    // by the event the engine's XrMenu pauses its XrManipulation with
    paused = false;
    menuActive;
    /**
     * @param app - The application.
     * @param rig - The camera's parent, which the session's poses are relative to.
     * @param onScale - Called when the user's scale changes.
     */
    constructor(app, rig, onScale) {
        this.app = app;
        this.rig = rig;
        this.onScale = onScale;
        // as each frame's poses arrive, before the scripts update: the engine's XrControllers
        // poses the hand and controller models in the world in its update, from the rig as it is
        // then, so moving the rig after it would leave them a frame behind the eyes
        this.updating = app.xr?.on('update', () => this.update()) ?? null;
        this.menuActive = app.on('xr:menu:active', (active) => {
            this.paused = !!active;
        });
    }
    /** Ends the grab, if any. */
    end() {
        this.first = null;
        this.second = null;
    }
    /** Ends the grab, if any, and puts the user back to real size. */
    reset() {
        this.end();
        if (this.scale !== 1) {
            this.rig.setLocalScale(1, 1, 1);
            this.scale = 1;
            this.onScale(1);
        }
    }
    destroy() {
        this.updating?.off();
        this.menuActive.off();
        this.end();
    }
    // a hand's position in the rig's space: the grip's pose is already, a tracked hand's wrist is in
    // the world
    handPosition(source, out) {
        if (source.grip)
            return out.copy(source.getLocalPosition());
        return rigInverse.transformPoint(source.hand.wrist.getPosition(), out);
    }
    rebase() {
        const { rig } = this;
        this.rigPosition.copy(rig.getPosition());
        this.rigYaw = yawOf(rig);
        this.rigScale = this.scale;
        this.setPosition.copy(this.rigPosition);
        this.setYaw = this.rigYaw;
        this.grabMid.add2(left$1, right$4).mulScalar(0.5);
        delta$2.sub2(right$4, left$1);
        this.grabDistance = delta$2.length();
        this.grabHeading = Math.hypot(delta$2.x, delta$2.z) > EPS_XZ$1 ? Math.atan2(delta$2.x, delta$2.z) : null;
    }
    update() {
        const { xr } = this.app;
        if (!xr?.active || this.paused || !this.enabled) {
            this.end();
            return;
        }
        const sources = xr.input.inputSources;
        const holding = (source) => sources.includes(source) && source.squeezing;
        if (this.first && !(holding(this.first) && holding(this.second))) {
            this.end();
        }
        rigInverse.copy(this.rig.getWorldTransform()).invert();
        if (!this.first) {
            let leftHand = null;
            let rightHand = null;
            let any = null;
            let other = null;
            for (const source of sources) {
                if (!source.squeezing || !usable$1(source))
                    continue;
                if (source.handedness === 'left' && !leftHand)
                    leftHand = source;
                else if (source.handedness === 'right' && !rightHand)
                    rightHand = source;
                if (!any)
                    any = source;
                else if (!other)
                    other = source;
            }
            // a pair of 'none' handedness, which some devices report, falls back to the first two
            [this.first, this.second] = leftHand && rightHand ? [leftHand, rightHand] : [any, other];
            if (this.first && this.second) {
                this.handPosition(this.first, left$1);
                this.handPosition(this.second, right$4);
                this.rebase();
            }
            else {
                this.end();
            }
            return;
        }
        this.handPosition(this.first, left$1);
        this.handPosition(this.second, right$4);
        // moved by something else (a teleport, a turn): carry on from where the rig is now
        const { rig } = this;
        if (!rig.getPosition().equals(this.setPosition) || yawOf(rig) !== this.setYaw) {
            this.rebase();
        }
        mid$1.add2(left$1, right$4).mulScalar(0.5);
        delta$2.sub2(right$4, left$1);
        const separation = delta$2.length();
        const heading = Math.hypot(delta$2.x, delta$2.z) > EPS_XZ$1 ? Math.atan2(delta$2.x, delta$2.z) : null;
        // Turning the hands turns the scene with them, so the rig the other way. A held turn or
        // scale (a degenerate heading, or the scale at its limit) rebases the grab on what was
        // applied, so the hands take over again at once
        let held = false;
        let yaw = this.rigYaw;
        if (heading !== null && this.grabHeading !== null) {
            yaw -= wrapPi$2(heading - this.grabHeading);
        }
        else {
            held = true;
        }
        // Raising the hands keeps the grabbed point's height above the floor in them (the scale
        // times the height stays), and spreading them grows the scene by the spread
        const rise = mid$1.y - this.grabMid.y;
        const lift = Math.sign(rise) * Math.max(Math.abs(rise) - HEIGHT_DEAD_ZONE, 0);
        const height = Math.max(this.grabMid.y, MIN_HEIGHT);
        let spread = 1;
        if (separation > EPS_SEPARATION$1 && this.grabDistance > EPS_SEPARATION$1) {
            spread = separation / this.grabDistance;
            if (spread > 1 + SPREAD_DEAD_ZONE$1)
                spread /= 1 + SPREAD_DEAD_ZONE$1;
            else if (spread < 1 - SPREAD_DEAD_ZONE$1)
                spread /= 1 - SPREAD_DEAD_ZONE$1;
            else
                spread = 1;
        }
        else {
            held = true;
        }
        const wanted = (this.rigScale * height) / (Math.max(height + lift, MIN_HEIGHT) * spread);
        const scale = math.clamp(wanted, 1 / MAX_SCENE_SCALE, 1 / MIN_SCENE_SCALE);
        held ||= scale !== wanted;
        // the world point between the hands at the grab's start stays between them across the
        // floor, and the rig, which stands on the floor, keeps its height
        grabbed.copy(this.grabMid);
        rotateY(grabbed, this.rigYaw).mulScalar(this.rigScale).add(this.rigPosition);
        position$1.copy(mid$1);
        rotateY(position$1, yaw).mulScalar(scale);
        position$1.sub2(grabbed, position$1);
        position$1.y = this.rigPosition.y;
        rig.setPosition(position$1);
        rig.setEulerAngles(0, yaw * math.RAD_TO_DEG, 0);
        rig.setLocalScale(scale, scale, scale);
        // read back, as the world transform rounds them to single precision
        this.setPosition.copy(rig.getPosition());
        this.setYaw = yawOf(rig);
        if (scale !== this.scale) {
            this.scale = scale;
            this.onScale(scale);
        }
        // the hands' rig-space positions are the same in the moved rig
        if (held)
            this.rebase();
    }
}


// An object is brought to the user as the session starts: standing PLACE_HEIGHT above their floor
// (about a table's), its near side PLACE_GAP in front of them, at real size up to PLACE_SIZE across
// and fitted to it beyond, and turned as it was, so they see the side the orbit camera showed. A
// scene held as one (an AR diorama) is shrunk by DIORAMA_SCALE instead, its bounds reaching its
// stray splats, and pinned at the start camera's spot on its floor, DIORAMA_REACH in front of them
const PLACE_HEIGHT = 0.8;
const PLACE_GAP = 0.35;
const PLACE_SIZE = 0.8;
const DIORAMA_SCALE = 1 / 40;
const DIORAMA_REACH = 0.6;
// Changes in the hands' separation within SPREAD_DEAD_ZONE of the grab's do not scale (as the
// two-hand grab's elsewhere), and the object stays from MIN_SCALE to MAX_SCALE of its placed size
const SPREAD_DEAD_ZONE = 0.15;
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
// below these the hands' separation, and its length across the floor, give no spread or heading
const EPS_SEPARATION = 1e-3;
const EPS_XZ = 1e-4;
const left = new Vec3();
const right$3 = new Vec3();
const mid = new Vec3();
const delta = new Vec3();
const base = new Vec3();
const offset$2 = new Vec3();
const point = new Vec3();
const turn = new Quat();
const bound = new BoundingBox();
const inverse = new Mat4();
const wrapPi = (angle) => {
    angle %= Math.PI * 2;
    if (angle > Math.PI)
        return angle - Math.PI * 2;
    if (angle <= -Math.PI)
        return angle + Math.PI * 2;
    return angle;
};
const usable = (source) => source.grip || !!(source.hand?.tracking && source.hand.wrist);
// a hand's position in the world: its grip's, or a tracked hand's wrist
const handPosition = (source, out) => out.copy(source.grip ? source.getPosition() : source.hand.wrist.getPosition());
/**
 * Holds an object in XR, or a scene as a diorama in AR, where the user manipulates it rather than
 * themselves. As the session starts it is placed in front of them at table height
 * ({@link XrObjectGrab#place}), and grabbing it with both hands (both grips, or two fists) moves it
 * about its base, the point the placement stood on the table: moving the hands together drags it,
 * lifting included, swinging them turns it about the vertical through its base, and spreading them
 * grows it there, so it stays standing where it is. Grabs only while {@link XrObjectGrab#enabled},
 * and waits while `xr:menu:active` is set, as the engine's XrManipulation does.
 */
class XrObjectGrab {
    /** Whether the user handles the splat this session (an object, or any splat in AR). */
    enabled = false;
    app;
    entity;
    rig;
    scene;
    // the base the placement stands on the table, in the splat's own space
    pinLocal = new Vec3();
    // the authored transform, which the session's end puts back, as the viewer's camera, collision
    // and annotations assume it
    homePosition = new Vec3();
    homeRotation = new Quat();
    homeScale = new Vec3();
    // the scale the placement gave it, which the grab's bounds are relative to
    placedScale = 1;
    paused = false;
    first = null;
    second = null;
    // the grab's start: the hands' midpoint, separation and heading across the floor (null when
    // degenerate), the object's base and transform, and the rig's, to notice a turn mid-grab
    grabMid = new Vec3();
    grabDistance = 0;
    grabHeading = null;
    grabBase = new Vec3();
    grabPosition = new Vec3();
    grabRotation = new Quat();
    grabScale = new Vec3();
    grabRigPosition = new Vec3();
    grabRigRotation = new Quat();
    // the turn as last applied, held while the heading is degenerate
    yaw = 0;
    updating;
    menuActive;
    /**
     * @param app - The application.
     * @param entity - The splat's entity, a child of the root.
     * @param rig - The camera's parent, where the user stands.
     * @param scene - Whether it is a scene, held as a diorama, or an object.
     */
    constructor(app, entity, rig, scene) {
        this.app = app;
        this.entity = entity;
        this.rig = rig;
        this.scene = scene;
        this.homePosition.copy(entity.getPosition());
        this.homeRotation.copy(entity.getRotation());
        this.homeScale.copy(entity.getLocalScale());
        this.updating = app.on('update', () => this.update());
        this.menuActive = app.on('xr:menu:active', (active) => {
            this.paused = !!active;
        });
    }
    /** Places the object in front of the rig, facing where it faces, from its authored transform. */
    place() {
        this.end();
        this.restoreHome();
        const { entity, rig } = this;
        const rigPosition = rig.getPosition();
        let scale;
        let reach;
        if (this.scene) {
            base.copy(rigPosition);
            scale = DIORAMA_SCALE;
            reach = DIORAMA_REACH;
        }
        else {
            this.worldBound();
            const { center, halfExtents: h } = bound;
            base.set(center.x, center.y - h.y, center.z);
            scale = Math.min(1, PLACE_SIZE / (2 * Math.max(h.x, h.y, h.z, 1e-6)));
            reach = PLACE_GAP + Math.max(h.x, h.z) * scale;
        }
        inverse.copy(entity.getWorldTransform()).invert();
        inverse.transformPoint(base, this.pinLocal);
        const { forward } = rig;
        delta.set(forward.x, 0, forward.z);
        if (delta.lengthSq() < 1e-8)
            delta.set(0, 0, -1);
        delta.normalize();
        // the base's new place, and the splat about it, scaled
        mid.set(rigPosition.x + delta.x * reach, rigPosition.y + PLACE_HEIGHT, rigPosition.z + delta.z * reach);
        offset$2.sub2(entity.getPosition(), base).mulScalar(scale);
        entity.setPosition(mid.add(offset$2));
        entity.setLocalScale(this.homeScale.x * scale, this.homeScale.y * scale, this.homeScale.z * scale);
        this.placedScale = scale;
    }
    /**
     * Moves the placed splat so its base stands at a point (an AR surface), keeping its size and turn.
     *
     * @param point - Where its base goes, in the world.
     */
    moveTo(point) {
        this.end();
        this.basePoint(base);
        offset$2.sub2(point, base).add(this.entity.getPosition());
        this.entity.setPosition(offset$2);
    }
    /** Puts the object back where it was authored, ending a grab. */
    restore() {
        this.end();
        this.restoreHome();
        this.placedScale = 1;
    }
    destroy() {
        this.updating.off();
        this.menuActive.off();
        this.end();
    }
    restoreHome() {
        this.entity.setPosition(this.homePosition);
        this.entity.setRotation(this.homeRotation);
        this.entity.setLocalScale(this.homeScale);
    }
    /**
     * Where the splat's base is in the world, as it stands now.
     *
     * @param out - Receives the base.
     * @returns `out`.
     */
    basePoint(out) {
        return this.entity.getWorldTransform().transformPoint(this.pinLocal, out);
    }
    // the object's bounds in the world, as it stands now, into bound
    worldBound() {
        const aabb = this.entity.gsplat?.resource?.aabb;
        if (aabb) {
            bound.setFromTransformedAabb(aabb, this.entity.getWorldTransform());
        }
        else {
            bound.center.copy(this.entity.getPosition());
            bound.halfExtents.set(0, 0, 0);
        }
    }
    end() {
        this.first = null;
        this.second = null;
    }
    begin() {
        handPosition(this.first, left);
        handPosition(this.second, right$3);
        this.grabMid.add2(left, right$3).mulScalar(0.5);
        delta.sub2(right$3, left);
        this.grabDistance = delta.length();
        this.grabHeading = Math.hypot(delta.x, delta.z) > EPS_XZ ? Math.atan2(delta.x, delta.z) : null;
        this.basePoint(this.grabBase);
        this.grabPosition.copy(this.entity.getPosition());
        this.grabRotation.copy(this.entity.getRotation());
        this.grabScale.copy(this.entity.getLocalScale());
        this.grabRigPosition.copy(this.rig.getPosition());
        this.grabRigRotation.copy(this.rig.getRotation());
        this.yaw = 0;
    }
    update() {
        const { xr } = this.app;
        if (!xr?.active || this.paused || !this.enabled) {
            this.end();
            return;
        }
        const sources = xr.input.inputSources;
        const holding = (source) => sources.includes(source) && source.squeezing && usable(source);
        if (this.first && !(holding(this.first) && holding(this.second)))
            this.end();
        if (!this.first) {
            let leftHand = null;
            let rightHand = null;
            let any = null;
            let other = null;
            for (const source of sources) {
                if (!source.squeezing || !usable(source))
                    continue;
                if (source.handedness === 'left' && !leftHand)
                    leftHand = source;
                else if (source.handedness === 'right' && !rightHand)
                    rightHand = source;
                if (!any)
                    any = source;
                else if (!other)
                    other = source;
            }
            // a pair of 'none' handedness, which some devices report, falls back to the first two
            [this.first, this.second] = leftHand && rightHand ? [leftHand, rightHand] : [any, other];
            if (this.first && this.second)
                this.begin();
            else
                this.end();
            return;
        }
        // turned or moved by something else (a snap turn): carry on from where everything is now
        const { rig } = this;
        if (!rig.getPosition().equals(this.grabRigPosition) || !rig.getRotation().equals(this.grabRigRotation)) {
            this.begin();
            return;
        }
        handPosition(this.first, left);
        handPosition(this.second, right$3);
        mid.add2(left, right$3).mulScalar(0.5);
        delta.sub2(right$3, left);
        const separation = delta.length();
        if (Math.hypot(delta.x, delta.z) > EPS_XZ && this.grabHeading !== null) {
            this.yaw = wrapPi(Math.atan2(delta.x, delta.z) - this.grabHeading);
        }
        // spreading the hands grows it past the dead zone, within its bounds about the placed size
        const spread = separation > EPS_SEPARATION && this.grabDistance > EPS_SEPARATION ? separation / this.grabDistance : 1;
        // the base follows the hands' midpoint; the object turns and scales about it
        base.sub2(mid, this.grabMid).add(this.grabBase);
        this.apply(this.ratioOf(spread), this.yaw, base);
    }
    /**
     * Starts scaling and turning the splat about its base by other means than the hands (a
     * phone's two fingers), from where it stands now; ends a grab.
     */
    startAdjust() {
        this.end();
        this.basePoint(this.grabBase);
        this.grabPosition.copy(this.entity.getPosition());
        this.grabRotation.copy(this.entity.getRotation());
        this.grabScale.copy(this.entity.getLocalScale());
    }
    /**
     * Scales and turns the splat about its base, against where it stood at
     * {@link XrObjectGrab#startAdjust}, as the hands' grab does.
     *
     * @param spread - How far apart the fingers are against their start, which scales it past the
     * grab's dead zone and within its bounds.
     * @param yaw - The turn about the vertical, in radians.
     */
    adjust(spread, yaw) {
        this.apply(this.ratioOf(spread), yaw, this.grabBase);
    }
    // the scale against the grab's start for a spread of the hands, past the dead zone and within
    // its bounds about the placed size
    ratioOf(spread) {
        const ratio = spread > 1 + SPREAD_DEAD_ZONE
            ? spread / (1 + SPREAD_DEAD_ZONE)
            : spread < 1 - SPREAD_DEAD_ZONE
                ? spread / (1 - SPREAD_DEAD_ZONE)
                : 1;
        const homeScale = this.homeScale.x || 1;
        const total = math.clamp((this.grabScale.x * ratio) / homeScale, this.placedScale * MIN_SCALE, this.placedScale * MAX_SCALE);
        return (total * homeScale) / this.grabScale.x;
    }
    // the splat as it stood at the grab's start, scaled by ratio and turned by yaw about its base,
    // which stands at baseAt
    apply(ratio, yaw, baseAt) {
        turn.setFromAxisAngle(Vec3.UP, yaw * math.RAD_TO_DEG);
        offset$2.sub2(this.grabPosition, this.grabBase);
        turn.transformVector(offset$2, offset$2).mulScalar(ratio);
        const { entity } = this;
        entity.setPosition(point.add2(baseAt, offset$2));
        entity.setRotation(turn.mul(this.grabRotation));
        entity.setLocalScale(this.grabScale.x * ratio, this.grabScale.y * ratio, this.grabScale.z * ratio);
    }
}


export { XrPalmMenu, XrArPlacement, XrGrabMove, XrObjectGrab };
