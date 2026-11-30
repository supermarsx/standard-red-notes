import { createContext, useContext } from 'react'

export const LoadingAppearance = createContext(true)

export const useSkeletonLoaders = () => useContext(LoadingAppearance)
