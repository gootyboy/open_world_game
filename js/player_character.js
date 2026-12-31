/**
 * player_character.js
 * Procedural realistic articulated 3D human explorer + 3D climbing rope & grappling hook.
 * 100% serverless (no external GLB/texture fetches) for file:// compatibility.
 */
(function (global) {
  "use strict";

  const DS = (global.DiamondSquare = global.DiamondSquare || {});

  function lerp(a, b, t) {
    return a + (b - a) * Math.min(1, Math.max(0, t));
  }

  /**
   * 3D Climbing Rope with real cylinder thickness (avoids 1px WebGL line limitation on macOS)
   * and a 3-prong metallic grappling hook at the anchor tip.
   */
  class ClimbingRope3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.group = new THREE.Group();
      this.group.visible = false;
      this.scene.add(this.group);

      this.segmentCount = 14;
      this.segments = [];
      this.thicknessScale = 1.0;

      const ropeGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.0, 6);
      const ropeMat = new THREE.MeshLambertMaterial({ color: 0xd9a760 }); // braided hemp/nylon rope

      for (let i = 0; i < this.segmentCount; i++) {
        const seg = new THREE.Mesh(ropeGeo, ropeMat);
        this.group.add(seg);
        this.segments.push(seg);
      }

      // 3-prong metallic grappling hook at the tip
      this.hookGroup = new THREE.Group();
      const metalMat = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 8), metalMat);
      this.hookGroup.add(shaft);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12), metalMat);
      ring.position.y = -0.18;
      this.hookGroup.add(ring);

      for (let k = 0; k < 3; k++) {
        const angle = (k * Math.PI * 2) / 3;
        const prongPivot = new THREE.Group();
        prongPivot.position.y = 0.14;
        prongPivot.rotation.y = angle;

        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.22, 6), metalMat);
        arm.position.set(0.07, -0.04, 0);
        arm.rotation.z = -0.85;
        prongPivot.add(arm);

        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, 6), metalMat);
        tip.position.set(0.14, -0.11, 0);
        tip.rotation.z = -2.2;
        prongPivot.add(tip);

        this.hookGroup.add(prongPivot);
      }

      this.group.add(this.hookGroup);

      this._p0 = new THREE.Vector3();
      this._p1 = new THREE.Vector3();
      this._mid = new THREE.Vector3();
      this._dir = new THREE.Vector3();
      this._up = new THREE.Vector3(0, 1, 0);
      this._quat = new THREE.Quaternion();
    }

    hide() {
      this.group.visible = false;
    }

    setScale(charScale) {
      this.thicknessScale = Math.max(0.01, charScale);
      this.hookGroup.scale.setScalar(this.thicknessScale);
    }

    /**
     * Updates the rope geometry between startPos (player hand) and endPos (hook / anchor).
     * sag > 0 creates a realistic flying arc (positive) or hanging catenary (negative).
     */
    update(startPos, endPos, sag = 0.0) {
      this.group.visible = true;
      const n = this.segmentCount;
      const rScale = this.thicknessScale;

      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;

        this._p0.lerpVectors(startPos, endPos, t0);
        this._p0.y += Math.sin(t0 * Math.PI) * sag;

        this._p1.lerpVectors(startPos, endPos, t1);
        this._p1.y += Math.sin(t1 * Math.PI) * sag;

        this._dir.subVectors(this._p1, this._p0);
        const len = this._dir.length();
        const seg = this.segments[i];

        if (len < 1e-4) {
          seg.visible = false;
          continue;
        }
        seg.visible = true;
        this._mid.addVectors(this._p0, this._p1).multiplyScalar(0.5);
        seg.position.copy(this._mid);
        seg.scale.set(rScale, len, rScale);
        this._dir.divideScalar(len);
        this._quat.setFromUnitVectors(this._up, this._dir);
        seg.quaternion.copy(this._quat);
      }

      // Orient grappling hook along the final rope segment
      this.hookGroup.position.copy(endPos);
      this.hookGroup.quaternion.copy(this._quat);
    }

    dispose() {
      this.scene.remove(this.group);
    }
  }

  /**
   * Realistic articulated 3D human explorer (scaled to ~1.12 units tall so mountains tower overhead)
   * with backpack-deployed inflatable raft + paddle for water and lava.
   */
  class PlayerCharacter3D {
    constructor(scene) {
      const THREE = global.THREE;
      this.scene = scene;
      this.root = new THREE.Group();
      this.root.rotation.order = "YXZ"; // Yaw first, then local Pitch (X) & Roll (Z) for wave tilting
      this.charScale = 0.035;
      this.root.scale.setScalar(this.charScale);
      this.animTime = 0;
      this.climbPhase = 0;
      this.paddlePhase = 0;

      // Materials (natural outdoor explorer palette)
      const skinMat = new THREE.MeshLambertMaterial({ color: 0xe2b18d });
      const hairMat = new THREE.MeshLambertMaterial({ color: 0x2b1d14 });
      const jacketMat = new THREE.MeshLambertMaterial({ color: 0xc2410c }); // expedition rust-orange jacket
      const jacketDarkMat = new THREE.MeshLambertMaterial({ color: 0x7c2d12 });
      const shirtMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const pantsMat = new THREE.MeshLambertMaterial({ color: 0x3b4252 }); // slate hiking trousers
      const beltMat = new THREE.MeshLambertMaterial({ color: 0x1e1b18 });
      const buckleMat = new THREE.MeshLambertMaterial({ color: 0xd4af37 });
      const bootMat = new THREE.MeshLambertMaterial({ color: 0x3f2a1d });
      const soleMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
      const packMat = new THREE.MeshLambertMaterial({ color: 0x365314 }); // olive hiking pack
      const packStrapMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
      const eyeWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const eyePupilMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

      // Ground contact shadow disc
      const shadowCanvas = document.createElement("canvas");
      shadowCanvas.width = 64;
      shadowCanvas.height = 64;
      const sCtx = shadowCanvas.getContext("2d");
      const sGrad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
      sGrad.addColorStop(0, "rgba(0, 0, 0, 0.55)");
      sGrad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
      sCtx.fillStyle = sGrad;
      sCtx.fillRect(0, 0, 64, 64);
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      this.shadowDisc = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 1.15),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
      );
      this.shadowDisc.rotation.x = -Math.PI / 2;
      this.shadowDisc.position.y = 0.04;
      this.root.add(this.shadowDisc);

      // Pelvis / Hips root (y = 1.02)
      this.pelvis = new THREE.Group();
      this.pelvis.position.y = 1.02;
      this.root.add(this.pelvis);

      const hipMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.22, 12), pantsMat);
      hipMesh.scale.set(1.15, 1, 0.78);
      this.pelvis.add(hipMesh);

      // Belt & buckle
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 12), beltMat);
      belt.scale.set(1.16, 1, 0.8);
      belt.position.y = 0.08;
      this.pelvis.add(belt);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.03), buckleMat);
      buckle.position.set(0, 0.08, 0.16);
      this.pelvis.add(buckle);

      // Torso (pivots at waist)
      this.torso = new THREE.Group();
      this.torso.position.y = 0.1;
      this.pelvis.add(this.torso);

      // Sculpted upper torso (jacket)
      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.56, 14), jacketMat);
      chest.scale.set(1.12, 1, 0.74);
      chest.position.y = 0.28;
      this.torso.add(chest);

      // Jacket collar & front zipper placket
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.09, 12), jacketDarkMat);
      collar.position.y = 0.56;
      this.torso.add(collar);

      const placket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.04), jacketDarkMat);
      placket.position.set(0, 0.28, 0.165);
      this.torso.add(placket);

      // Hiking Backpack on back (-Z)
      const packGroup = new THREE.Group();
      packGroup.position.set(0, 0.30, -0.22);
      const packMain = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.20), packMat);
      packGroup.add(packMain);
      const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.36, 10), packStrapMat);
      packTop.rotation.z = Math.PI / 2;
      packTop.position.set(0, 0.24, 0);
      packGroup.add(packTop);
      // Shoulder straps wrapping forward
      for (const sx of [-0.14, 0.14]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.28), packStrapMat);
        strap.position.set(sx, 0.02, 0.16);
        packGroup.add(strap);
      }
      this.torso.add(packGroup);

      // Neck & Head (realistic ~7.5-heads-tall adult human proportions)
      this.headGroup = new THREE.Group();
      this.headGroup.position.y = 0.59;
      this.torso.add(this.headGroup);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.11, 10), skinMat);
      neck.position.y = 0.045;
      this.headGroup.add(neck);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 14), skinMat);
      head.scale.set(0.88, 1.12, 0.96);
      head.position.y = 0.21;
      this.headGroup.add(head);

      // Hair crown + back cap
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.136, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat
      );
      hairCap.scale.set(0.91, 1.12, 0.99);
      hairCap.position.set(0, 0.222, -0.012);
      hairCap.rotation.x = -0.18;
      this.headGroup.add(hairCap);

      // Ears
      for (const ex of [-0.115, 0.115]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), skinMat);
        ear.scale.set(0.55, 1.2, 0.8);
        ear.position.set(ex, 0.20, 0.0);
        this.headGroup.add(ear);
      }

      // Nose
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.05, 6), skinMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0.195, 0.128);
      this.headGroup.add(nose);

      // Eyes & Eyebrows
      for (const ex of [-0.044, 0.044]) {
        const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), eyeWhiteMat);
        eyeW.position.set(ex, 0.22, 0.11);
        this.headGroup.add(eyeW);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 8), eyePupilMat);
        pupil.position.set(ex, 0.22, 0.122);
        this.headGroup.add(pupil);

        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.009, 0.012), hairMat);
        brow.position.set(ex, 0.246, 0.116);
        this.headGroup.add(brow);
      }

      // Helper: build articulated arm
      const buildArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.29, 0.51, 0);

        const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), jacketMat);
        shoulder.add(deltoid);

        const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.30, 10), jacketMat);
        upperArm.position.y = -0.15;
        shoulder.add(upperArm);

        const elbow = new THREE.Group();
        elbow.position.y = -0.30;
        shoulder.add(elbow);

        const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), jacketDarkMat);
        elbow.add(elbowJoint);

        const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.044, 0.27, 10), shirtMat);
        forearm.position.y = -0.135;
        elbow.add(forearm);

        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
        hand.scale.set(0.85, 1.15, 0.72);
        hand.position.y = -0.295;
        elbow.add(hand);

        return { shoulder, elbow, hand };
      };

      this.leftArm = buildArm(1);
      this.rightArm = buildArm(-1);
      this.torso.add(this.leftArm.shoulder);
      this.torso.add(this.rightArm.shoulder);

      // Helper: build articulated leg
      const buildLeg = (side) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.115, -0.06, 0);

        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.44, 10), pantsMat);
        thigh.position.y = -0.22;
        hip.add(thigh);

        const knee = new THREE.Group();
        knee.position.y = -0.44;
        hip.add(knee);

        const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), pantsMat);
        knee.add(kneeCap);

        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.052, 0.40, 10), pantsMat);
        shin.position.y = -0.20;
        knee.add(shin);

        // Rugged hiking boot (reaches y = -0.52 from knee -> total leg length 0.96 + 0.06 = 1.02)
        const bootGroup = new THREE.Group();
        bootGroup.position.y = -0.44;
        const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.22), bootMat);
        bootUpper.position.set(0, 0.01, 0.045);
        bootGroup.add(bootUpper);

        const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.24), soleMat);
        bootSole.position.set(0, -0.055, 0.045);
        bootGroup.add(bootSole);

        knee.add(bootGroup);

        return { hip, knee };
      };

      this.leftLeg = buildLeg(1);
      this.rightLeg = buildLeg(-1);
      this.pelvis.add(this.leftLeg.hip);
      this.pelvis.add(this.rightLeg.hip);

      // -----------------------------------------------------------------------
      // Inflatable Raft (deploys from backpack on water or lava) & Paddle
      // -----------------------------------------------------------------------
      this.raftGroup = new THREE.Group();
      this.raftGroup.visible = false;

      this.raftTubeMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b }); // bright expedition yellow-orange
      const raftFloorMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const raftStripeMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

      // Side pontoons (left & right tubes)
      const sideTubeGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.55, 14);
      sideTubeGeo.rotateX(Math.PI / 2);
      for (const rx of [-0.62, 0.62]) {
        const tube = new THREE.Mesh(sideTubeGeo, this.raftTubeMat);
        tube.position.set(rx, 0.24, 0);
        this.raftGroup.add(tube);

        // Grip stripes along pontoons
        for (const rz of [-0.45, 0, 0.45]) {
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.02, 6, 14), raftStripeMat);
          band.position.set(rx, 0.24, rz);
          this.raftGroup.add(band);
        }
      }

      // Rounded bow (+Z) & stern (-Z) inflatable tubes
      const endTubeGeo = new THREE.TorusGeometry(0.62, 0.24, 12, 20, Math.PI);
      const bow = new THREE.Mesh(endTubeGeo, this.raftTubeMat);
      bow.rotation.x = Math.PI / 2;
      bow.position.set(0, 0.26, 0.76);
      this.raftGroup.add(bow);

      const stern = new THREE.Mesh(endTubeGeo, this.raftTubeMat);
      stern.rotation.x = Math.PI / 2;
      stern.rotation.z = Math.PI;
      stern.position.set(0, 0.24, -0.76);
      this.raftGroup.add(stern);

      // Slatted floor & inflatable seat thwart
      const floor = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 1.65), raftFloorMat);
      floor.position.set(0, 0.10, 0);
      this.raftGroup.add(floor);

      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 10), this.raftTubeMat);
      seat.rotation.z = Math.PI / 2;
      seat.position.set(0, 0.26, -0.1);
      this.raftGroup.add(seat);

      this.root.add(this.raftGroup);

      // Independent abandoned raft mesh (used when explorer leaps out at the last moment in a whirlpool)
      this.abandonedRaft = this.raftGroup.clone();
      this.abandonedRaft.visible = false;
      this.scene.add(this.abandonedRaft);

      // Double-bladed expedition paddle (held while rafting)
      this.paddleGroup = new THREE.Group();
      this.paddleGroup.visible = false;
      const shaftMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const bladeMat = new THREE.MeshLambertMaterial({ color: 0x0ea5e9 });
      const paddleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.25, 8), shaftMat);
      paddleShaft.rotation.z = Math.PI / 2;
      this.paddleGroup.add(paddleShaft);
      for (const bx of [-1.22, 1.22]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.03), bladeMat);
        blade.position.set(bx, 0, 0);
        this.paddleGroup.add(blade);
      }
      this.paddleGroup.position.set(0, 0.34, 0.44);
      this.torso.add(this.paddleGroup);

      // 3D Parachute Canopy + Rigging Lines (deploys when self-destructing / bailing out of an airplane!)
      this.parachuteGroup = new THREE.Group();
      this.parachuteGroup.visible = false;
      const canopyGeo = new THREE.SphereGeometry(2.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
      const canopyMat = new THREE.MeshLambertMaterial({ color: 0xef4444, side: THREE.DoubleSide });
      const canopy = new THREE.Mesh(canopyGeo, canopyMat);
      canopy.position.set(0, 4.1, -0.05);
      this.parachuteGroup.add(canopy);
      const stripeGeo = new THREE.TorusGeometry(2.12, 0.09, 6, 20);
      stripeGeo.rotateX(Math.PI / 2);
      const canopyRim = new THREE.Mesh(stripeGeo, new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
      canopyRim.position.set(0, 4.15, -0.05);
      this.parachuteGroup.add(canopyRim);

      const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
      const lineGeo = new THREE.CylinderGeometry(0.015, 0.015, 3.1, 4);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const line = new THREE.Mesh(lineGeo, lineMat);
        const rx = Math.cos(ang) * 0.95;
        const rz = Math.sin(ang) * 0.95;
        line.position.set(rx, 2.75, rz - 0.05);
        line.rotation.z = Math.cos(ang) * 0.48;
        line.rotation.x = -Math.sin(ang) * 0.48;
        this.parachuteGroup.add(line);
      }
      this.root.add(this.parachuteGroup);

      this.rope = new ClimbingRope3D(scene);
      this.rope.setScale(this.charScale);
      this.scene.add(this.root);
    }

    /**
     * Scales the explorer and climbing rope proportionally to the active terrain scale.
     */
    setScale(scale) {
      this.charScale = Math.max(0.01, scale);
      this.root.scale.setScalar(this.charScale);
      this.rope.setScale(this.charScale);
      if (this.abandonedRaft) {
        this.abandonedRaft.scale.setScalar(this.charScale);
      }
    }

    /**
     * Sets raft appearance for water (bright yellow-orange) vs lava (heat-shielded metallic silver-red).
     */
    setRaftStyle(fluidType) {
      if (!this.raftTubeMat) return;
      if (fluidType === "lava") {
        this.raftTubeMat.color.setHex(0xd1d5db); // heat-reflective thermal raft on lava
      } else {
        this.raftTubeMat.color.setHex(0xf59e0b); // bright expedition yellow-orange on water
      }
    }

    /**
     * Returns world position of the right hand (or chest/hand midpoint) for attaching the climbing rope.
     */
    getRopeHandWorldPos(outVec) {
      this.root.updateMatrixWorld(true);
      this.rightArm.hand.getWorldPosition(outVec);
      return outVec;
    }

    /**
     * Updates procedural character animation based on movement state & slope.
     * state: "idle" | "walk" | "sprint" | "throw" | "climb" | "raft_deploy" | "raft"
     */
    updateAnimation(
      dt,
      {
        state = "idle",
        speed = 0,
        slopeRad = 0,
        throwProgress = 0,
        raftProgress = 0,
        fluidType = "water",
        raftPitch = 0,
        raftRoll = 0,
        isAirborne = false,
      } = {}
    ) {
      const k = Math.min(1, dt * 11);
      if (this.parachuteGroup) {
        this.parachuteGroup.visible = state === "parachute";
      }

      // Default target angles
      let pelvisY = 1.02;
      let torsoPitch = 0;
      let torsoYaw = 0;
      let headPitch = 0;
      let headYaw = 0;

      let lArmX = 0, lArmZ = 0.08, lElbowX = -0.15;
      let rArmX = 0, rArmZ = -0.08, rElbowX = -0.15;
      let lLegX = 0, lKneeX = 0.05;
      let rLegX = 0, rKneeX = 0.05;

      // Raft & paddle visibility defaults
      this.paddleGroup.visible = state === "raft";
      this.shadowDisc.visible = state !== "raft" && state !== "jump" && state !== "fall_raft_deploy" && state !== "swim";

      if (state === "swim") {
        // Realistic horizontal front-crawl swimming stroke in open water!
        this.raftGroup.visible = false;
        this.animTime += dt * (speed > 0.02 ? 7.8 : 2.6);
        const s = Math.sin(this.animTime);
        const c = Math.cos(this.animTime);
        const activeAmp = speed > 0.02 ? 1.0 : 0.25;

        // Tilt body horizontally into the water surface, head lifted up to breathe
        this.root.rotation.x = lerp(this.root.rotation.x, 1.28, Math.min(1, dt * 8));
        this.root.rotation.z = lerp(this.root.rotation.z, s * 0.18 * activeAmp, Math.min(1, dt * 8));

        pelvisY = 0.22 + Math.sin(this.animTime * 0.6) * 0.04;
        torsoPitch = 0.08;
        torsoYaw = s * 0.25 * activeAmp;
        headPitch = -0.95; // chin up above water!
        headYaw = s * 0.18 * activeAmp;

        // Alternating freestyle arm strokes
        lArmX = -2.4 + s * 1.15 * activeAmp;
        rArmX = -2.4 - s * 1.15 * activeAmp;
        lArmZ = 0.28 + Math.max(0, c) * 0.35 * activeAmp;
        rArmZ = -0.28 - Math.max(0, -c) * 0.35 * activeAmp;
        lElbowX = -0.35 - Math.max(0, -s) * 0.85 * activeAmp;
        rElbowX = -0.35 - Math.max(0, s) * 0.85 * activeAmp;

        // Flutter-kick legs behind
        lLegX = 0.22 + s * 0.42 * activeAmp;
        rLegX = 0.22 - s * 0.42 * activeAmp;
        lKneeX = 0.20 + Math.max(0, s) * 0.25 * activeAmp;
        rKneeX = 0.20 + Math.max(0, -s) * 0.25 * activeAmp;
      } else if (state === "parachute") {
        // Gentle parachute glide pose: hands raised holding risers, legs dangling in wind!
        this.raftGroup.visible = false;
        this.animTime += dt * 3.0;
        const sway = Math.sin(this.animTime) * 0.08;
        this.root.rotation.x = lerp(this.root.rotation.x, 0.08, Math.min(1, dt * 6));
        this.root.rotation.z = lerp(this.root.rotation.z, sway, Math.min(1, dt * 6));
        if (this.parachuteGroup) {
          const inflate = Math.min(1, Math.max(0.2, raftProgress || 1));
          this.parachuteGroup.scale.set(inflate, inflate, inflate);
        }
        pelvisY = 1.08;
        torsoPitch = 0.06;
        headPitch = 0.14;
        lArmX = -2.65;
        rArmX = -2.65;
        lArmZ = 0.35;
        rArmZ = -0.35;
        lElbowX = -0.45;
        rElbowX = -0.45;
        lLegX = 0.12 + sway;
        rLegX = -0.08 - sway;
        lKneeX = 0.35;
        rKneeX = 0.25;
      } else if (state === "jump") {
        // Unmistakable athletic leap / dive-jump pose (arms reaching up & forward, lead knee driven up, trail leg extended)
        this.raftGroup.visible = false;
        this.root.rotation.x = lerp(this.root.rotation.x, 0.24, Math.min(1, dt * 10));
        this.root.rotation.z = lerp(this.root.rotation.z, 0, Math.min(1, dt * 10));

        this.animTime += dt * 6.0;
        const flail = Math.sin(this.animTime) * 0.14;
        pelvisY = 1.18;
        torsoPitch = 0.26;
        headPitch = -0.18; // looking ahead toward splashdown
        lArmX = -2.45 + flail; // arms thrust high overhead/forward
        rArmX = -2.25 - flail;
        lArmZ = 0.42;
        rArmZ = -0.42;
        lElbowX = -0.35;
        rElbowX = -0.35;
        lLegX = -0.95; // lead knee driven up high
        rLegX = 0.55;  // trailing leg extended behind from push-off
        lKneeX = 1.25;
        rKneeX = 0.35;
      } else if (state === "fall_raft_deploy" || state === "raft_deploy") {
        // Reach behind to backpack, pull out raft, and inflate it (works in mid-air while falling into lava/water!)
        const p = Math.max(0, Math.min(1, raftProgress));
        this.setRaftStyle(fluidType);
        this.raftGroup.visible = true;
        this.root.rotation.x = lerp(this.root.rotation.x, 0, Math.min(1, dt * 8));
        this.root.rotation.z = lerp(this.root.rotation.z, 0, Math.min(1, dt * 8));

        // First half: pull small bundle from backpack; second half: drop & inflate to full size beneath feet
        if (p < 0.45) {
          const u = p / 0.45;
          torsoPitch = 0.15 - u * 0.08;
          headPitch = state === "fall_raft_deploy" ? 0.35 : 0.1; // glance down at lava/water below!
          lArmX = 0.5 + u * 1.1; // reaching back to backpack
          rArmX = 0.5 + u * 1.1;
          lArmZ = 0.25;
          rArmZ = -0.25;
          lElbowX = -1.35;
          rElbowX = -1.35;
          if (state === "fall_raft_deploy") {
            lLegX = -0.35;
            rLegX = 0.15;
            lKneeX = 0.65;
            rKneeX = 0.45;
          }

          const s = 0.18 + u * 0.15;
          this.raftGroup.scale.set(s, s, s);
          this.raftGroup.position.set(0, 1.35 - u * 0.35, -0.32 + u * 0.55);
          this.raftGroup.rotation.set(0, 0, 0);
        } else {
          const u = (p - 0.45) / 0.55;
          // Springy inflation pop
          const pop = 1 + Math.sin(u * Math.PI) * 0.14;
          const s = (0.33 + u * 0.67) * pop;
          this.raftGroup.scale.set(s, s, s);
          this.raftGroup.position.set(0, (1 - u) * 0.7, (1 - u) * 0.25);
          this.raftGroup.rotation.set(0, 0, 0);

          // Step/tuck into inflating raft ready for splashdown!
          pelvisY = 1.02 - u * 0.52;
          torsoPitch = 0.18 * (1 - u);
          headPitch = state === "fall_raft_deploy" ? 0.25 * (1 - u) : 0;
          lArmX = -0.85;
          rArmX = -0.85;
          lElbowX = -0.6;
          rElbowX = -0.6;
          lLegX = -u * 1.15;
          rLegX = -u * 1.15;
          lKneeX = u * 1.1;
          rKneeX = u * 1.1;
        }
      } else if (state === "raft") {
        // Seated inside the inflated raft; root tilts pitch & roll with the waves (up to ~45° on big swells!)
        this.setRaftStyle(fluidType);
        this.raftGroup.visible = true;
        this.raftGroup.scale.set(1, 1, 1);

        this.animTime += dt * 2.4;
        const subtleBob = isAirborne ? 0 : Math.sin(this.animTime) * 0.03;
        this.raftGroup.position.set(0, subtleBob, 0);
        this.raftGroup.rotation.set(0, 0, 0);

        // Tilt the entire raft + seated explorer together so they ride the wave angle naturally
        this.root.rotation.x = lerp(this.root.rotation.x, raftPitch, Math.min(1, dt * 8.5));
        this.root.rotation.z = lerp(this.root.rotation.z, raftRoll, Math.min(1, dt * 8.5));

        pelvisY = 0.48 + subtleBob;
        lLegX = -1.25;
        rLegX = -1.25;
        lKneeX = 1.15;
        rKneeX = 1.15;

        if (isAirborne) {
          // Brace naturally while catching air over a big wave crest!
          torsoPitch = 0.08 - raftPitch * 0.25;
          torsoYaw = 0;
          lArmX = -1.35;
          rArmX = -1.35;
          lArmZ = 0.30;
          rArmZ = -0.30;
          lElbowX = -0.65;
          rElbowX = -0.65;
          this.paddleGroup.rotation.y = lerp(this.paddleGroup.rotation.y, 0, Math.min(1, dt * 8));
          this.paddleGroup.rotation.z = lerp(this.paddleGroup.rotation.z, 0, Math.min(1, dt * 8));
        } else {
          const padSpeed = speed > 0.02 ? 6.8 : 0.8;
          this.paddlePhase += dt * padSpeed;
          const ps = Math.sin(this.paddlePhase);
          const pc = Math.cos(this.paddlePhase);
          const activeAmp = speed > 0.02 ? 1.0 : 0.15;

          torsoPitch = 0.16 + Math.abs(ps) * 0.08 * activeAmp;
          torsoYaw = ps * 0.24 * activeAmp;
          lArmX = -1.05 + ps * 0.35 * activeAmp;
          rArmX = -1.05 - ps * 0.35 * activeAmp;
          lArmZ = 0.22;
          rArmZ = -0.22;
          lElbowX = -0.75 - pc * 0.25 * activeAmp;
          rElbowX = -0.75 + pc * 0.25 * activeAmp;

          this.paddleGroup.rotation.y = ps * 0.35 * activeAmp;
          this.paddleGroup.rotation.z = pc * 0.28 * activeAmp;
        }
      } else {
        this.raftGroup.visible = false;
        // Smoothly return upright when stepping back onto land
        this.root.rotation.x = lerp(this.root.rotation.x, 0, Math.min(1, dt * 10));
        this.root.rotation.z = lerp(this.root.rotation.z, 0, Math.min(1, dt * 10));
      }

      if (state === "idle") {
        this.animTime += dt * 1.8;
        const breath = Math.sin(this.animTime);
        pelvisY = 1.02 + breath * 0.008;
        torsoPitch = 0.02 + breath * 0.015;
        headYaw = Math.sin(this.animTime * 0.45) * 0.14;
        lArmZ = 0.09 + breath * 0.02;
        rArmZ = -0.09 - breath * 0.02;
      } else if (state === "walk" || state === "sprint") {
        const isSprint = state === "sprint";
        const freq = isSprint ? 11.5 : 7.5;
        this.animTime += dt * freq;
        const s = Math.sin(this.animTime);
        const c = Math.cos(this.animTime);

        const stride = isSprint ? 0.72 : 0.48;
        const armSwing = isSprint ? 0.85 : 0.46;

        // Slight natural forward lean when walking up gentle hills, slight back lean downhill
        const hillLean = Math.max(-0.18, Math.min(0.28, slopeRad * 0.45));
        torsoPitch = (isSprint ? 0.18 : 0.07) + hillLean;
        torsoYaw = -s * 0.08;
        pelvisY = 1.01 + Math.abs(c) * (isSprint ? 0.065 : 0.035);
        headPitch = -hillLean * 0.5;

        lLegX = s * stride;
        rLegX = -s * stride;
        // Natural knee bend during forward swing & uphill step
        lKneeX = Math.max(0.06, -c * (isSprint ? 0.9 : 0.55) + Math.max(0, slopeRad * 0.5));
        rKneeX = Math.max(0.06, c * (isSprint ? 0.9 : 0.55) + Math.max(0, slopeRad * 0.5));

        lArmX = -s * armSwing;
        rArmX = s * armSwing;
        lElbowX = isSprint ? -1.15 : -0.35 - Math.max(0, -s) * 0.35;
        rElbowX = isSprint ? -1.15 : -0.35 - Math.max(0, s) * 0.35;
      } else if (state === "throw") {
        // Realistic wind-up (0..0.45) and overhead rope throw release (0.45..1.0)
        const p = Math.max(0, Math.min(1, throwProgress));
        torsoPitch = -0.15 + p * 0.42;
        torsoYaw = -0.35 + p * 0.65;
        headPitch = -0.32; // looking up at the cliff target
        pelvisY = 0.98;

        if (p < 0.45) {
          const w = p / 0.45;
          rArmX = -0.6 - w * 2.1; // wind up overhead & back
          rArmZ = -0.25;
          rElbowX = -0.9;
        } else {
          const r = (p - 0.45) / 0.55;
          rArmX = -2.7 + r * 1.45; // whip forward & upward
          rArmZ = -0.12;
          rElbowX = -0.35 + r * 0.2;
        }
        lArmX = -0.55;
        lElbowX = -0.6;
        lLegX = -0.22;
        lKneeX = 0.25;
        rLegX = 0.2;
        rKneeX = 0.2;
      } else if (state === "climb") {
        // Realistic hand-over-hand rope climbing on steep mountain face
        const climbRate = speed > 0.05 ? 6.2 : 0.0;
        this.climbPhase += dt * climbRate;
        const s = Math.sin(this.climbPhase);
        const c = Math.cos(this.climbPhase);

        // Lean closely into the steep mountain face
        torsoPitch = 0.38 + Math.min(0.28, Math.max(0, slopeRad - 0.55) * 0.45);
        torsoYaw = s * 0.14;
        headPitch = -0.45; // look up along the climbing rope
        pelvisY = 0.96 + Math.abs(c) * 0.04;

        // Alternating arms reaching high overhead and pulling down the rope
        lArmX = -2.15 + s * 0.65;
        rArmX = -2.15 - s * 0.65;
        lArmZ = 0.14;
        rArmZ = -0.14;
        lElbowX = -0.75 - Math.max(0, s) * 0.75;
        rElbowX = -0.75 - Math.max(0, -s) * 0.75;

        // High-knee mountain stepping
        lLegX = -0.45 - s * 0.48;
        rLegX = -0.45 + s * 0.48;
        lKneeX = 0.75 + Math.max(0, -s) * 0.65;
        rKneeX = 0.75 + Math.max(0, s) * 0.65;
      }

      // Smoothly interpolate all joints
      this.pelvis.position.y = lerp(this.pelvis.position.y, pelvisY, k);
      this.torso.rotation.x = lerp(this.torso.rotation.x, torsoPitch, k);
      this.torso.rotation.y = lerp(this.torso.rotation.y, torsoYaw, k);
      this.headGroup.rotation.x = lerp(this.headGroup.rotation.x, headPitch, k);
      this.headGroup.rotation.y = lerp(this.headGroup.rotation.y, headYaw, k);

      this.leftArm.shoulder.rotation.x = lerp(this.leftArm.shoulder.rotation.x, lArmX, k);
      this.leftArm.shoulder.rotation.z = lerp(this.leftArm.shoulder.rotation.z, lArmZ, k);
      this.leftArm.elbow.rotation.x = lerp(this.leftArm.elbow.rotation.x, lElbowX, k);

      this.rightArm.shoulder.rotation.x = lerp(this.rightArm.shoulder.rotation.x, rArmX, k);
      this.rightArm.shoulder.rotation.z = lerp(this.rightArm.shoulder.rotation.z, rArmZ, k);
      this.rightArm.elbow.rotation.x = lerp(this.rightArm.elbow.rotation.x, rElbowX, k);

      this.leftLeg.hip.rotation.x = lerp(this.leftLeg.hip.rotation.x, lLegX, k);
      this.leftLeg.knee.rotation.x = lerp(this.leftLeg.knee.rotation.x, lKneeX, k);

      this.rightLeg.hip.rotation.x = lerp(this.rightLeg.hip.rotation.x, rLegX, k);
      this.rightLeg.knee.rotation.x = lerp(this.rightLeg.knee.rotation.x, rKneeX, k);
    }

    dispose() {
      this.rope.dispose();
      this.scene.remove(this.root);
      if (this.abandonedRaft) {
        this.scene.remove(this.abandonedRaft);
      }
    }
  }

  DS.ClimbingRope3D = ClimbingRope3D;
  DS.PlayerCharacter3D = PlayerCharacter3D;
})(window);
