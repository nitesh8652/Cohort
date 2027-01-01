import { Router } from "express";
import authRoutes from './auth.routes.js'
import conversationRoutes from './conversation.routes.js'
import documentRoutes from './document.routes.js'
import memoryRoutes from './memory.routes.js'
import healthRoutes from './health.routes.js'

const router = Router()
router.use('/auth',(_req, res, next)=>{
    res.set('Cache-Control','no-store')
    next()
}, authRoutes)
router.use("/conversation",conversationRoutes)
router.use("/documents", documentRoutes)
router.use("/memory", memoryRoutes)
router.use("/health", healthRoutes)

export default router